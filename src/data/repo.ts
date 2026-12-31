import type { Collection } from "dexie";
import { useLiveQuery } from "dexie-react-hooks";
import { create } from "zustand";
import { db, uid, type Mark, type Media, type Place, type Poi, type Trip } from "./db";
import { cityOf, isPref, placePath, prefOf, getRegion, childLayerUrl } from "../geo/regions";
import { cityIn, locate } from "../geo/locate";
import { scoped } from "./scope";

export type TripFull = Trip & { places: Place[]; media: Media[]; marks: Mark[] };

/** 일본 가게가 어느 시·구인지. 기록에는 현까지만 적고(예전 앱에서도 그대로 보이게) 좌표로 찾아 이 폰에 적어 둠 */
const CITY = "handdang-jpcity:1", spotKey = (p: { lat: number | null; lng: number | null }) => `${p.lng},${p.lat}`;
const useCities = create<Record<string, string>>(() => { try { return JSON.parse(localStorage.getItem(CITY) ?? "{}"); } catch { return {}; } });
function keepCities(got: Record<string, string>) {
  if (!Object.keys(got).length) return;
  useCities.setState(got);
  try { localStorage.setItem(CITY, JSON.stringify(useCities.getState())); } catch { /* 저장이 안 되면 켜 둔 동안만 */ }
}
const asking = new Set<string>();
/** 아직 모르는 곳은 뒤에서 찾아 둠. 못 받으면 다음에 다시 */
async function findCities(places: Place[]) {
  const got: Record<string, string> = {};
  for (const p of places) {
    const k = spotKey(p);
    if (asking.has(k)) continue;
    asking.add(k);
    try { got[k] = await cityIn(p.regionCode, p.lng!, p.lat!); } catch { asking.delete(k); }
  }
  keepCities(got);
}

/** 삭제되지 않은 모든 여행 + 장소 + 미디어 (두 사람 기록 규모에선 통째로 읽어도 충분히 빠름) */
export function useAllTrips(): TripFull[] | undefined {
  const cities = useCities();
  return useLiveQuery(async () => {
    const [trips, places, media, marks] = await Promise.all([db.trips.toArray(), db.places.toArray(), db.media.toArray(), db.marks.where("kind").anyOf("paw", "say").toArray()]);
    // 제주 구역이 생기기 전에 쓴 기록도 구역에 들어가게, 저장된 경로 대신 지금 경로로 읽음
    for (const p of places) if (/^KR-50\d{8}$/.test(p.regionCode)) p.regionPath = placePath(p.regionCode);
    const far: Place[] = [];
    for (const p of places) if (!p.deletedAt && p.lat != null && p.lng != null && isPref(p.regionCode) && childLayerUrl(p.regionCode)) {
      const c = cities[spotKey(p)];
      if (c) { p.regionCode = c; p.regionPath = placePath(c); } else far.push(p);
    }
    if (far.length) void findCities(far);
    const pBy = group(places.filter((p) => !p.deletedAt), (p) => p.tripId);
    const mBy = group(media.filter((m) => !m.deletedAt && m.tripId), (m) => m.tripId!);
    const kBy = group(marks.filter((k) => !k.deletedAt), (k) => k.target);
    return trips
      .filter((t) => !t.deletedAt)
      .map((t) => ({ ...t, places: (pBy[t.id] ?? []).sort((a, b) => +!a.poi - +!b.poi || a.updatedAt - b.updatedAt), media: (mBy[t.id] ?? []).sort((a, b) => a.sort - b.sort), marks: kBy[t.id] ?? [] }))
      .sort((a, b) => (b.startDate ?? "").localeCompare(a.startDate ?? "") || b.createdAt - a.createdAt);
  }, [cities]);
}

function group<T>(xs: T[], key: (x: T) => string): Record<string, T[]> {
  const o: Record<string, T[]> = {};
  for (const x of xs) (o[key(x)] ??= []).push(x);
  return o;
}

export type Visit = { visits: number; last: string | null };

/** 지역 코드별 방문 횟수 — 여행 단위로 센다. 한 여행에서 같은 구의 동 3곳 → 구는 1회 */
export function computeVisits(trips: TripFull[]): Map<string, Visit> {
  const m = new Map<string, Visit>();
  for (const t of trips) {
    if (t.status !== "confirmed") continue;
    const codes = new Map<string, string | null>();
    for (const p of t.places) {
      const d = p.visitedOn ?? t.startDate;
      for (const c of new Set(p.regionPath.flatMap((c) => [c, cityOf(c)]))) { // 구를 다녀오면 그 시도
        const prev = codes.get(c);
        if (prev === undefined || (d && (!prev || d > prev))) codes.set(c, d ?? null);
      }
    }
    for (const [c, d] of codes) {
      const v = m.get(c) ?? { visits: 0, last: null };
      v.visits++;
      if (d && (!v.last || d > v.last)) v.last = d;
      m.set(c, v);
    }
  }
  return m;
}

export const shadeStep = (n: number) => (n <= 0 ? 0 : n === 1 ? 1 : n === 2 ? 2 : n <= 4 ? 3 : 4);

type DraftPoi = { name: string; regionCode: string; lat: number | null; lng: number | null; poi: Poi };

export type DraftPhoto = {
  id: string; // media id (사진 파일은 db.blobs에 같은 id로 이미 들어가 있음)
  width: number;
  height: number;
  bytes: number;
  takenAt: number | null;
  lat: number | null;
  lng: number | null;
};

export type TripInput = {
  id?: string;
  title: string;
  startDate: string | null;
  endDate: string | null;
  memo: string;
  tags: string[];
  author: string;
  regionCodes: string[]; // 지역만 고른 장소
  pois: DraftPoi[]; // 가게·장소 검색으로 고른 곳
  youtube: { id: string; start: number | null; url: string; title: string }[];
  blogs?: { url: string; title: string }[];
  status?: "draft" | "confirmed"; // draft = 가고 싶은 곳(계획). 지도 칠하기·타임라인 연도엔 안 들어감
  photos: DraftPhoto[];
};

/** 팀에 아직 안 알린 새 기록 [기록, 시각]. 서버에 올라간 뒤 알림 (sync/push.ts) */
export const TELL = "handdang-tell";
function tellLater(id: string) {
  const k = scoped(TELL), old: [string, number][] = JSON.parse(localStorage.getItem(k) ?? "[]");
  localStorage.setItem(k, JSON.stringify([...old, [id, Date.now()]].slice(-20)));
}

export async function saveTrip(input: TripInput): Promise<string> {
  const now = Date.now();
  const id = input.id ?? uid();
  await db.transaction("rw", db.trips, db.places, db.media, async () => {
    const prev = input.id ? await db.trips.get(input.id) : undefined;
    if (input.status !== "draft" && prev?.status !== "confirmed") tellLater(id);
    await db.trips.put({
      id,
      title: input.title.trim() || "이름 없는 여행",
      startDate: input.startDate,
      endDate: input.endDate,
      memo: input.memo,
      tags: input.tags,
      albumUrl: prev?.albumUrl ?? null,
      status: input.status ?? "confirmed",
      source: prev?.source ?? "manual",
      author: prev?.author ?? input.author,
      createdAt: prev?.createdAt ?? now,
      updatedAt: now,
      deletedAt: null,
    });

    // 장소: 지역만 고른 곳은 코드로, 가게는 (출처, id)로 비교해 추가/삭제
    const oldPlaces = (await db.places.where("tripId").equals(id).toArray()).filter((p) => !p.deletedAt);
    const keyOf = (p: { regionCode: string; poi?: Poi | null }) => (p.poi ? `${p.poi.source}:${p.poi.id}` : `r:${p.regionCode}`);
    const want = new Map<string, Omit<Place, "id" | "tripId" | "updatedAt" | "deletedAt">>();
    keepCities(Object.fromEntries(input.pois.filter((d) => /^JP-\d{5}$/.test(d.regionCode) && d.lat != null).map((d) => [spotKey(d), d.regionCode])));
    for (const d of input.pois.map((d) => (d.lat == null ? d : { ...d, regionCode: prefOf(d.regionCode) })))
      want.set(keyOf(d), { regionCode: d.regionCode, regionPath: placePath(d.regionCode), name: d.name, lat: d.lat, lng: d.lng, visitedOn: null, memo: "", poi: d.poi });
    for (const code of input.regionCodes)
      want.set(`r:${code}`, { regionCode: code, regionPath: placePath(code), name: getRegion(code)?.name ?? code, lat: null, lng: null, visitedOn: null, memo: "", poi: null });
    const nth = [...want.keys()], at = (k: string) => now + nth.indexOf(k); // 순서 칸이 따로 없어, 고친 시각을 1ms씩 달리해 고른 순서를 남김
    const have = new Set<string>();
    for (const p of oldPlaces) {
      const k = keyOf(p);
      if (!want.has(k)) await db.places.update(p.id, { deletedAt: now, updatedAt: now });
      else { have.add(k); await db.places.update(p.id, { ...want.get(k)!, updatedAt: at(k) }); }
    }
    for (const [k, v] of want) {
      if (have.has(k)) continue;
      await db.places.put({ id: uid(), tripId: id, ...v, updatedAt: at(k), deletedAt: null });
    }

    // 유튜브
    const oldMedia = (await db.media.where("tripId").equals(id).toArray()).filter((m) => !m.deletedAt && m.kind === "youtube");
    const keepYt = new Set(input.youtube.map((y) => y.id));
    for (const m of oldMedia) if (!keepYt.has(m.youtubeId!)) await db.media.update(m.id, { deletedAt: now, updatedAt: now });
    const byYt = new Map(oldMedia.map((m) => [m.youtubeId, m]));
    for (const [i, y] of input.youtube.entries()) {
      const ex = byYt.get(y.id);
      await db.media.put({
        id: ex?.id ?? uid(), tripId: id, placeId: null, kind: "youtube", url: y.url, youtubeId: y.id,
        startSeconds: y.start, title: y.title, description: ex?.description ?? "",
        thumbnailUrl: `https://i.ytimg.com/vi/${y.id}/hqdefault.jpg`, sort: i, updatedAt: now, deletedAt: null,
      });
    }

    // 블로그 링크
    const oldBlogs = (await db.media.where("tripId").equals(id).toArray()).filter((m) => !m.deletedAt && m.kind === "blog");
    const blogs = input.blogs ?? [];
    const keepB = new Set(blogs.map((b) => b.url));
    for (const m of oldBlogs) if (!keepB.has(m.url)) await db.media.update(m.id, { deletedAt: now, updatedAt: now });
    const byUrl = new Map(oldBlogs.map((m) => [m.url, m]));
    for (const [i, b] of blogs.entries()) {
      const ex = byUrl.get(b.url);
      await db.media.put({
        id: ex?.id ?? uid(), tripId: id, placeId: null, kind: "blog", url: b.url, youtubeId: null,
        startSeconds: null, title: b.title, description: ex?.description ?? "",
        thumbnailUrl: null, sort: i, updatedAt: now, deletedAt: null,
      });
    }

    // 사진: 빠진 건 지우고, 새로 넣은 건 추가 (순서만 바뀐 건 sort만 갱신)
    const oldPhotos = (await db.media.where("tripId").equals(id).toArray()).filter((m) => !m.deletedAt && m.kind === "photo");
    const keepPh = new Set(input.photos.map((p) => p.id));
    for (const m of oldPhotos) if (!keepPh.has(m.id)) await db.media.update(m.id, { deletedAt: now, updatedAt: now });
    const oldById = new Map(oldPhotos.map((m) => [m.id, m]));
    for (const [i, ph] of input.photos.entries()) {
      const ex = oldById.get(ph.id);
      if (ex) { if (ex.sort !== i) await db.media.update(ph.id, { sort: i, updatedAt: now }); continue; }
      await db.media.put(photoRow(id, ph, i, now));
    }
  });
  return id;
}

function photoRow(tripId: string, ph: DraftPhoto, sort: number, now: number): Media {
  return {
    id: ph.id, tripId, placeId: null, kind: "photo", url: "", youtubeId: null, startSeconds: null, title: "", description: "",
    thumbnailUrl: null, sort, storagePath: `${ph.id}.jpg`, width: ph.width, height: ph.height, bytes: ph.bytes,
    takenAt: ph.takenAt, lat: ph.lat, lng: ph.lng, updatedAt: now, deletedAt: null,
  };
}

/** 기록 화면에서 바로 사진 더하기 */
export async function addPhotos(tripId: string, photos: DraftPhoto[]) {
  const now = Date.now();
  const n = await db.media.where("tripId").equals(tripId).filter((m) => m.kind === "photo" && !m.deletedAt).count();
  await db.media.bulkPut(photos.map((p, i) => photoRow(tripId, p, n + i, now)));
  await db.trips.update(tripId, { updatedAt: now });
}

/** 계획에 넣은 가게들의 도는 순서. 순서 칸이 따로 없어 고친 시각으로 남김 (이 묶음은 맨 뒤로 가지만 묶음마다 번호를 따로 매김) */
export async function setPlaceOrder(ids: string[]) {
  const now = Date.now();
  await db.transaction("rw", db.places, async () => { for (const [i, id] of ids.entries()) await db.places.update(id, { updatedAt: now + i }); });
}

export async function removePhoto(mediaId: string) {
  const now = Date.now();
  await db.media.update(mediaId, { deletedAt: now, updatedAt: now });
}

/** 저장하지 않고 닫은 초안의 사진 파일 정리 */
export async function dropDraftBlobs(ids: string[]) {
  for (const id of ids) if (!(await db.media.get(id))) await db.blobs.delete(id);
}

/** 계획 → 다녀온 기록 */
export async function markVisited(id: string) {
  tellLater(id);
  await db.trips.update(id, { status: "confirmed", updatedAt: Date.now() });
}

export async function deleteTrip(id: string) {
  const now = Date.now();
  await db.transaction("rw", db.trips, db.places, db.media, db.marks, async () => {
    await db.trips.update(id, { deletedAt: now, updatedAt: now });
    // 먼저 따로 지운 것은 그대로 둠: 되살릴 때 함께 돌아오지 않게
    for (const q of inTrip(id)) await q.filter((x) => !x.deletedAt).modify({ deletedAt: now, updatedAt: now });
  });
}
const inTrip = (id: string) => [db.places.where("tripId").equals(id), db.media.where("tripId").equals(id), db.marks.where("target").equals(id)] as Collection<{ deletedAt: number | null; updatedAt: number }>[];

/** 지운 기록을 되살릴 수 있는 기간. 서버도 이만큼 뒤에 사진 파일을 지움 (functions/photo KEEP_DAYS) */
export const KEEP_MS = 30 * 864e5;
export const useTrash = () => useLiveQuery(async () => (await db.trips.filter((t) => !!t.deletedAt && t.deletedAt > Date.now() - KEEP_MS).toArray()).sort((a, b) => b.deletedAt! - a.deletedAt!), []) ?? [];
/** 여행을 지울 때 함께 지워진 것만 되살림 */
export async function restoreTrip(id: string) {
  const now = Date.now();
  await db.transaction("rw", db.trips, db.places, db.media, db.marks, async () => {
    const at = (await db.trips.get(id))?.deletedAt;
    if (!at) return;
    await db.trips.update(id, { deletedAt: null, updatedAt: now });
    for (const q of inTrip(id)) await q.filter((x) => x.deletedAt === at).modify({ deletedAt: null, updatedAt: now });
  });
}

/** 예전에 다녀온 곳을 한꺼번에 칠한 기록. 날짜를 모르는 곳을 이 하나에 모음 */
export const OLD_TAG = "예전에 다녀온 곳";
export const oldTrip = (trips: TripFull[]) => trips.find((t) => t.tags.includes(OLD_TAG) && !t.startDate && t.status === "confirmed");
/** 예전에 다녀온 곳을 codes로 맞춤 (사진·메모·가게는 그대로) */
export async function paintOld(old: TripFull | undefined, codes: string[], author: string) {
  const now = Date.now(), id = old?.id ?? uid();
  const lands = (old?.places ?? []).filter((p) => !p.poi);
  if (!codes.length) return old && old.places.length === lands.length && !old.media.length && !old.memo ? deleteTrip(id) : undefined;
  await db.transaction("rw", db.trips, db.places, async () => {
    if (old) await db.trips.update(id, { updatedAt: now });
    else await db.trips.put({ id, title: OLD_TAG, startDate: null, endDate: null, memo: "", tags: [OLD_TAG], albumUrl: null, status: "confirmed", source: "manual", author, createdAt: now, updatedAt: now, deletedAt: null });
    for (const p of lands) if (!codes.includes(p.regionCode)) await db.places.update(p.id, { deletedAt: now, updatedAt: now });
    for (const c of codes) if (!lands.some((p) => p.regionCode === c))
      await db.places.put({ id: uid(), tripId: id, regionCode: c, regionPath: placePath(c), name: getRegion(c)?.name ?? c, lat: null, lng: null, visitedOn: null, memo: "", poi: null, updatedAt: now, deletedAt: null });
  });
}

/** 이미 등록된 유튜브 영상인지 (중복 알림용) */
export async function findYoutubeOwner(ytId: string, exceptTrip?: string): Promise<Trip | null> {
  const ms = await db.media.where("youtubeId").equals(ytId).toArray();
  for (const m of ms) {
    if (m.deletedAt || !m.tripId || m.tripId === exceptTrip) continue;
    const t = await db.trips.get(m.tripId);
    if (t && !t.deletedAt) return t;
  }
  return null;
}

// ---------- 내보내기 / 가져오기 ----------
export async function exportJSON(): Promise<Blob> {
  const data = {
    app: "kimgane-map",
    schema: 1,
    exportedAt: new Date().toISOString(),
    trips: await db.trips.toArray(),
    places: await db.places.toArray(),
    media: await db.media.toArray(),
    marks: await db.marks.toArray(),
  };
  return new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
}

export async function importJSON(file: File): Promise<number> {
  const j = await file.text().then(JSON.parse).catch(() => null);
  if (j?.app !== "kimgane-map") throw new Error("한땅한땅 내보내기 파일이 아니에요");
  // 같은 id는 더 최근에 수정된 쪽을 남김
  await db.transaction("rw", db.trips, db.places, db.media, db.marks, async () => {
    for (const [table, rows] of [[db.trips, j.trips], [db.places, j.places], [db.media, j.media], [db.marks, j.marks]] as const) {
      for (const row of rows ?? []) {
        const ex = await (table as any).get(row.id);
        if (!ex || (row.updatedAt ?? 0) >= (ex.updatedAt ?? 0)) await (table as any).put(row);
      }
    }
  });
  return (j.trips ?? []).length;
}

/** 예전엔 해외 장소가 나라(예: 일본) 단위였음 → 좌표가 있으면 광역 지역(예: 후쿠오카현)으로 옮김. 매번 실행해도 안전 */
export async function relocateOverseas() {
  const all = await db.places.toArray();
  const now = Date.now();
  for (const p of all) {
    if (p.deletedAt || p.lat == null || p.lng == null) continue;
    const r = getRegion(p.regionCode);
    if (!r || r.level !== 0 || p.regionCode === "KR" || !childLayerUrl(p.regionCode)) continue;
    const code = await locate(p.lng, p.lat, p.regionCode).catch(() => null);
    if (code && code !== p.regionCode) await db.places.update(p.id, { regionCode: code, regionPath: placePath(code), updatedAt: now });
  }
}
