import { useLiveQuery } from "dexie-react-hooks";
import { db, uid, type Media, type Place, type Trip } from "./db";
import { pathOf, getRegion } from "../geo/regions";

export type TripFull = Trip & { places: Place[]; media: Media[] };

/** 삭제되지 않은 모든 여행 + 장소 + 미디어 (두 사람 기록 규모에선 통째로 읽어도 충분히 빠름) */
export function useAllTrips(): TripFull[] | undefined {
  return useLiveQuery(async () => {
    const [trips, places, media] = await Promise.all([db.trips.toArray(), db.places.toArray(), db.media.toArray()]);
    const pBy = group(places.filter((p) => !p.deletedAt), (p) => p.tripId);
    const mBy = group(media.filter((m) => !m.deletedAt && m.tripId), (m) => m.tripId!);
    return trips
      .filter((t) => !t.deletedAt)
      .map((t) => ({ ...t, places: pBy[t.id] ?? [], media: (mBy[t.id] ?? []).sort((a, b) => a.sort - b.sort) }))
      .sort((a, b) => (b.startDate ?? "").localeCompare(a.startDate ?? "") || b.createdAt - a.createdAt);
  });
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
      for (const c of p.regionPath) {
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

export type TripInput = {
  id?: string;
  title: string;
  startDate: string | null;
  endDate: string | null;
  memo: string;
  tags: string[];
  author: string;
  regionCodes: string[];
  youtube: { id: string; start: number | null; url: string; title: string }[];
};

export async function saveTrip(input: TripInput): Promise<string> {
  const now = Date.now();
  const id = input.id ?? uid();
  await db.transaction("rw", db.trips, db.places, db.media, async () => {
    const prev = input.id ? await db.trips.get(input.id) : undefined;
    await db.trips.put({
      id,
      title: input.title.trim() || "이름 없는 여행",
      startDate: input.startDate,
      endDate: input.endDate,
      memo: input.memo,
      tags: input.tags,
      albumUrl: prev?.albumUrl ?? null,
      status: "confirmed",
      source: prev?.source ?? "manual",
      author: prev?.author ?? input.author,
      createdAt: prev?.createdAt ?? now,
      updatedAt: now,
      deletedAt: null,
    });

    // 장소: 코드 기준으로 비교해 추가/삭제
    const oldPlaces = (await db.places.where("tripId").equals(id).toArray()).filter((p) => !p.deletedAt);
    const keep = new Set(input.regionCodes);
    for (const p of oldPlaces) if (!keep.has(p.regionCode)) await db.places.update(p.id, { deletedAt: now, updatedAt: now });
    const have = new Set(oldPlaces.map((p) => p.regionCode));
    for (const code of input.regionCodes) {
      if (have.has(code)) continue;
      await db.places.put({
        id: uid(), tripId: id, regionCode: code, regionPath: pathOf(code), name: getRegion(code)?.name ?? code,
        lat: null, lng: null, visitedOn: null, memo: "", updatedAt: now, deletedAt: null,
      });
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
  });
  return id;
}

export async function deleteTrip(id: string) {
  const now = Date.now();
  await db.transaction("rw", db.trips, db.places, db.media, async () => {
    await db.trips.update(id, { deletedAt: now, updatedAt: now });
    await db.places.where("tripId").equals(id).modify({ deletedAt: now, updatedAt: now });
    await db.media.where("tripId").equals(id).modify({ deletedAt: now, updatedAt: now });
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
  };
  return new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
}

export async function importJSON(file: File): Promise<number> {
  const j = JSON.parse(await file.text());
  if (j.app !== "kimgane-map") throw new Error("김가네 대동여지도 내보내기 파일이 아니에요");
  // 같은 id는 더 최근에 수정된 쪽을 남김
  await db.transaction("rw", db.trips, db.places, db.media, async () => {
    for (const [table, rows] of [[db.trips, j.trips], [db.places, j.places], [db.media, j.media]] as const) {
      for (const row of rows ?? []) {
        const ex = await (table as any).get(row.id);
        if (!ex || (row.updatedAt ?? 0) >= (ex.updatedAt ?? 0)) await (table as any).put(row);
      }
    }
  });
  return (j.trips ?? []).length;
}
