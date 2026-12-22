// 두 휴대폰 동기화.
// 이 기기의 IndexedDB가 먼저(오프라인에서도 기록 가능), 서버는 둘이 나눠 갖는 사본.
//  1) 사진 파일 올리기 → 2) 바뀐 행 올리기(push) → 3) 서버에서 그 뒤로 바뀐 행 받기(pull)
// 같은 행을 둘이 고치면 updatedAt이 더 나중인 쪽이 남음 (서버 트리거 keep_newest도 같은 규칙).
import { create } from "zustand";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { db, setLocalWriteListener, withRemote, type PhotoBlob } from "../data/db";
import { supabase } from "./supabase";
import { usePrefs } from "../lib/store";
import { callFn } from "../lib/tour";

type TableName = "trips" | "places" | "media";
const TABLES: TableName[] = ["trips", "places", "media"];

// 앱 필드(camelCase) ↔ 서버 열(snake_case). 열 목록을 고정해 두면 행마다 키가 달라도 안전
const COLUMNS: Record<TableName, string[]> = {
  trips: ["id", "title", "startDate", "endDate", "memo", "tags", "albumUrl", "status", "source", "author", "createdAt", "updatedAt", "deletedAt"],
  places: ["id", "tripId", "regionCode", "regionPath", "name", "lat", "lng", "visitedOn", "memo", "poi", "updatedAt", "deletedAt"],
  media: [
    "id", "tripId", "placeId", "kind", "url", "youtubeId", "startSeconds", "title", "description", "thumbnailUrl", "sort",
    "storagePath", "width", "height", "bytes", "takenAt", "lat", "lng", "updatedAt", "deletedAt",
  ],
};
const snake = (k: string) => k.replace(/[A-Z]/g, (c) => "_" + c.toLowerCase());

function toRow(table: TableName, obj: any) {
  const r: any = {};
  for (const k of COLUMNS[table]) r[snake(k)] = obj[k] ?? (k === "memo" || k === "title" || k === "description" || k === "url" || k === "name" || k === "author" ? "" : null);
  if (table === "trips") r.tags ??= [];
  return r;
}
function fromRow(table: TableName, row: any) {
  const o: any = {};
  for (const k of COLUMNS[table]) o[k] = row[snake(k)] ?? null;
  for (const k of ["createdAt", "updatedAt", "deletedAt", "takenAt"]) if (o[k] != null) o[k] = Number(o[k]);
  if (table === "trips") o.tags ??= [];
  for (const k of ["startDate", "endDate", "visitedOn"]) if (typeof o[k] === "string") o[k] = o[k].slice(0, 10);
  for (const k of ["memo", "title", "description", "url", "name", "author"]) if (k in o && o[k] == null) o[k] = "";
  o.dirty = 0;
  return o;
}

// ───────── 상태 (설정 화면에 표시) ─────────
export type SyncState = {
  phase: "off" | "idle" | "syncing" | "offline" | "error";
  lastSync: number | null;
  pending: number;
  error: string | null;
};
export const useSync = create<SyncState>(() => ({ phase: "off", lastSync: null, pending: 0, error: null }));

const cursorKey = (t: TableName) => `kimgane-sync:${t}`;

let running: Promise<void> | null = null;
let again = false;
let timer: ReturnType<typeof setTimeout> | null = null;

/** 곧 동기화 (짧은 시간에 여러 번 불려도 한 번만) */
export function scheduleSync(ms = 1200) {
  if (!supabase) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { timer = null; void syncNow(); }, ms);
}

export async function syncNow(): Promise<void> {
  if (!supabase) return;
  if (running) { again = true; return running; }
  running = (async () => {
    do {
      again = false;
      if (!navigator.onLine) { await setPending("offline"); break; }
      useSync.setState({ phase: "syncing", error: null });
      try {
        await checkMember();
        await uploadPhotos();
        await push();
        await pull();
        useSync.setState({ lastSync: Date.now() });
        await setPending("idle");
      } catch (e) {
        const msg = (e as Error)?.message ?? String(e);
        console.warn("sync", e);
        useSync.setState({ error: msg });
        await setPending(/fetch|network|offline/i.test(msg) ? "offline" : "error");
        break;
      }
    } while (again);
  })().finally(() => { running = null; });
  return running;
}

// ───────── 내 가족 ─────────
export type MyInfo = { family_id: string | null; role: "owner" | "member" | null; name: string; admin: boolean; open_signup: boolean };
export const useMe = create<{ me: MyInfo | null }>(() => ({ me: null }));
const INVITE = "kimgane-invite";
export const pendingInvite = () => localStorage.getItem(INVITE);
/** 초대 링크(?invite=코드)로 들어오면 코드를 기억해 두고 주소에서 지움 */
export function captureInvite() {
  const u = new URL(location.href);
  const c = u.searchParams.get("invite");
  if (!c) return;
  if (/^[0-9a-f]{32}$/.test(c)) localStorage.setItem(INVITE, c);
  u.searchParams.delete("invite");
  history.replaceState(null, "", u.pathname + u.search + u.hash);
}

/** 가족이 없는 계정이면 아무것도 올리거나 받지 않음 (RLS가 막지만, 화면에 이유를 보여 주려고). 초대 코드가 있으면 여기서 들어감 */
async function checkMember() {
  if (useMe.getState().me?.family_id) return;
  let me = await rpc<MyInfo>("my_info");
  const code = pendingInvite();
  if (me.family_id && code) localStorage.removeItem(INVITE); // 이미 가족이 있으면 초대는 쓰지 않음
  if (!me.family_id && code) {
    const { error } = await supabase!.rpc("accept_invite", { p_code: code });
    localStorage.removeItem(INVITE);
    if (error) throw new Error(error.message);
    me = await rpc<MyInfo>("my_info");
  }
  useMe.setState({ me });
  if (!me.family_id) throw new Error("아직 가족에 들어가 있지 않아요. 가족에게 초대 링크를 받아 열어 주세요.");
  // 새 휴대폰: 서버에 정해 둔 내 이름을 그대로 씀
  if (me.name && !usePrefs.getState().author) usePrefs.getState().setAuthor(me.name);
}

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase!.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

/** 내 이름 저장. 이 휴대폰에서 쓰던 이름(예: '남편')으로 쓴 기록의 작성자도 바꿈 */
export async function saveMyName(name: string) {
  const old = usePrefs.getState().author;
  if (supabase && useMe.getState().me?.family_id) {
    await rpc("set_my_name", { p_name: name, p_old: old || null });
    useMe.setState((s) => ({ me: s.me && { ...s.me, name: name.trim() } }));
  }
  usePrefs.getState().setAuthor(name.trim());
  await withRemote(async () => { if (old) await db.trips.filter((t) => t.author === old).modify({ author: name.trim() }); }).catch(() => {});
  scheduleSync(0);
}

/** 우리 가족 구성원 이름 */
export async function familyNames(): Promise<{ name: string; owner: boolean }[]> {
  const { data } = await supabase!.from("members").select("display_name, role").order("created_at");
  return (data ?? []).map((m) => ({ name: m.display_name || "이름 없음", owner: m.role === "owner" }));
}

/** 계정 지우기 / 가족 전체 지우기 → 이 기기 기록도 지우고 로그아웃 */
export async function deleteAccount(action: "delete_me" | "delete_family") {
  const raw = await callFn("account", { action });
  const j = JSON.parse(raw || "{}");
  if (!j.ok) throw new Error(j.error ?? "지우지 못했어요");
  stopSync();
  resetCursors();
  await db.delete();
  await supabase!.auth.signOut().catch(() => {});
  location.reload();
}

/** 초대 링크 만들기 (newFamily: 새 가족 — 앱 주인만) */
export async function makeInvite(newFamily: boolean) {
  const code = await rpc<string>("create_invite", { p_new_family: newFamily });
  return `${location.origin}${location.pathname}?invite=${code}`;
}

async function setPending(phase: SyncState["phase"]) {
  const n = (await Promise.all([db.trips, db.places, db.media].map((t: any) => t.where("dirty").equals(1).count()))).reduce((a, b) => a + b, 0)
    + (await db.blobs.where("uploaded").equals(0).count());
  useSync.setState({ phase, pending: n });
}

async function push() {
  for (const t of TABLES) {
    const table = db[t] as any;
    const rows: any[] = await table.where("dirty").equals(1).toArray();
    for (let i = 0; i < rows.length; i += 200) {
      const chunk = rows.slice(i, i + 200);
      const { error } = await supabase!.from(t).upsert(chunk.map((r) => toRow(t, r)), { onConflict: "id" });
      if (error) throw new Error(`${t} 올리기 실패: ${error.message}`);
      // 올리는 사이 또 고친 행은 dirty 그대로 두기
      await withRemote(async () => {
        for (const r of chunk) {
          const cur = await table.get(r.id);
          if (cur && cur.updatedAt === r.updatedAt) await table.update(r.id, { dirty: 0 });
        }
      });
    }
  }
}

async function pull() {
  for (const t of TABLES) {
    const table = db[t] as any;
    let cursor = localStorage.getItem(cursorKey(t)) ?? "1970-01-01T00:00:00Z";
    for (;;) {
      // 커밋 순서가 뒤바뀐 행을 놓치지 않게 1분 겹쳐서 읽음 (같은 행을 다시 받아도 결과는 같음)
      const since = new Date(new Date(cursor).getTime() - 60_000).toISOString();
      const { data, error } = await supabase!.from(t).select("*").gt("synced_at", since).order("synced_at").limit(1000);
      if (error) throw new Error(`${t} 받기 실패: ${error.message}`);
      if (!data?.length) break;
      await withRemote(async () => {
        for (const row of data) {
          const remote = fromRow(t, row);
          const local = await table.get(remote.id);
          if (local && local.dirty && local.updatedAt > remote.updatedAt) continue; // 이 기기 쪽이 더 최신 → 다음 push에서 올라감
          if (local && !local.dirty && local.updatedAt === remote.updatedAt) continue;
          await table.put(remote);
        }
      });
      const last = data[data.length - 1].synced_at as string;
      const advanced = last > cursor;
      cursor = last;
      localStorage.setItem(cursorKey(t), cursor);
      if (data.length < 1000 || !advanced) break;
    }
  }
}

// ───────── 사진 ─────────
// 새 사진은 Cloudflare R2: storagePath "r2:가족ID/사진ID.webp". 옛 사진은 Supabase Storage "가족ID/사진ID.webp" 또는 "사진ID.jpg".
// 썸네일은 확장자 앞에 _t. R2 주소는 서버 함수 photo가 10분짜리로 만들어 줌(키는 서버에만).
const thumbOf = (p: string) => p.replace(/(\.\w+)$/, "_t$1");
const R2 = "r2:";
async function pathOf(mediaId: string) {
  return (await db.media.get(mediaId))?.storagePath || `${mediaId}.jpg`;
}

async function photoFn(op: "put" | "get", keys: string[]): Promise<Record<string, string>> {
  const { data, error } = await supabase!.functions.invoke("photo", { body: { op, keys } });
  if (error || !data?.urls) throw new Error(`사진 주소 받기 실패: ${error?.message ?? data?.error ?? ""}`);
  return data.urls;
}

async function uploadPhotos() {
  const pending: PhotoBlob[] = await db.blobs.where("uploaded").equals(0).toArray();
  const fam = useMe.getState().me?.family_id;
  if (!fam) return;
  for (const b of pending) {
    const m = await db.media.get(b.id);
    if (!m) continue; // 저장 안 한 초안 사진
    if (m.deletedAt) { await db.blobs.delete(b.id); continue; }
    const type = (b.full ?? b.thumb).type || "image/jpeg";
    let path = m.storagePath || "";
    if (!path.startsWith(R2)) { // 아직 서버에 없는 사진 → R2로
      path = `${R2}${fam}/${b.id}.${type === "image/webp" ? "webp" : "jpg"}`;
      await db.media.update(b.id, { storagePath: path, updatedAt: Date.now() }); // 바로 다음 push에서 올라감
    }
    const key = path.slice(R2.length);
    const urls = await photoFn("put", b.full ? [key, thumbOf(key)] : [thumbOf(key)]);
    const put = async (k: string, body: Blob) => {
      const r = await fetch(urls[k], { method: "PUT", body, headers: { "content-type": type } });
      if (!r.ok) throw new Error(`사진 올리기 실패: ${r.status}`);
    };
    if (b.full) await put(key, b.full);
    await put(thumbOf(key), b.thumb);
    await db.blobs.update(b.id, { uploaded: 1, full: null });
  }
}

/** 크게 보기용 원본 주소 */
export async function fullUrl(mediaId: string) {
  return signedUrl(await pathOf(mediaId));
}

const signed = new Map<string, { url: string; exp: number }>();
// 타임라인처럼 한꺼번에 여러 장을 부르면 한 번의 요청으로 모아서 받음
let batch: { keys: Set<string>; wait: Promise<Record<string, string>> } | null = null;
function r2Get(key: string) {
  if (!batch) {
    const keys = new Set<string>();
    const wait = new Promise<Record<string, string>>((res, rej) => setTimeout(() => { batch = null; photoFn("get", [...keys]).then(res, rej); }, 30));
    batch = { keys, wait };
  }
  batch.keys.add(key);
  return batch.wait.then((u) => u[key] ?? null);
}

/** 이 기기에 없는 사진은 서버에서 잠깐 쓸 수 있는 주소를 받아서 보여 줌 */
export async function signedUrl(path: string): Promise<string | null> {
  if (!supabase) return null;
  const hit = signed.get(path);
  if (hit && hit.exp > Date.now()) return hit.url;
  let url: string | null = null;
  if (path.startsWith(R2)) {
    url = await r2Get(path.slice(R2.length)).catch(() => null);
    if (url) signed.set(path, { url, exp: Date.now() + 8 * 60_000 });
  } else {
    const { data } = await supabase.storage.from("photos").createSignedUrl(path, 3600);
    url = data?.signedUrl ?? null;
    if (url) signed.set(path, { url, exp: Date.now() + 50 * 60_000 });
  }
  return url;
}

/** 관리자: 옛 사진을 R2로 옮기기 (한 번에 20장) */
export async function migratePhotos(): Promise<{ moved: number; failed: string[]; left: number }> {
  const { data, error } = await supabase!.functions.invoke("photo", { body: { op: "migrate" } });
  if (error || data?.error) throw new Error(error?.message ?? data.error);
  return data;
}

/** 썸네일은 받아서 이 기기에 저장해 둠 (오프라인에서도 보이게) */
export async function fetchThumb(mediaId: string): Promise<Blob | null> {
  const url = await signedUrl(thumbOf(await pathOf(mediaId)));
  if (!url) return null;
  const res = await fetch(url).catch(() => null);
  if (!res?.ok) return null;
  const blob = await res.blob();
  await db.blobs.put({ id: mediaId, thumb: blob, full: null, uploaded: 1 });
  return blob;
}

/** 우리 가족 사진 용량, 앱 주인이면 전체 합계도 */
export type Usage = { mine: number; all: number | null; supa: number | null; left: number | null };
export async function photoUsage(): Promise<Usage | null> {
  if (!supabase) return null;
  const [a, b, c, d] = await Promise.all(["photo_usage", "photo_usage_all", "supabase_photo_bytes", "photos_left"].map((f) => supabase!.rpc(f)));
  const n = (r: { data: unknown; error: unknown }) => (r.error || r.data == null ? null : Number(r.data));
  return a.error ? null : { mine: Number(a.data), all: n(b), supa: n(c), left: n(d) };
}

// ───────── 시작 / 정지 ─────────
let channel: RealtimeChannel | null = null;
let interval: ReturnType<typeof setInterval> | null = null;
const onFocus = () => document.visibilityState === "visible" && scheduleSync(300);
const onOnline = () => scheduleSync(300);

export function startSync() {
  if (!supabase || channel) return;
  setLocalWriteListener(() => scheduleSync());
  channel = supabase.channel("kimgane-changes");
  for (const t of TABLES) channel.on("postgres_changes", { event: "*", schema: "public", table: t }, () => scheduleSync(500));
  channel.subscribe();
  document.addEventListener("visibilitychange", onFocus);
  window.addEventListener("online", onOnline);
  window.addEventListener("offline", () => useSync.setState({ phase: "offline" }));
  interval = setInterval(() => scheduleSync(0), 5 * 60_000);
  void syncNow();
}

export function stopSync() {
  useMe.setState({ me: null });
  setLocalWriteListener(null);
  if (channel) { void supabase?.removeChannel(channel); channel = null; }
  document.removeEventListener("visibilitychange", onFocus);
  window.removeEventListener("online", onOnline);
  if (interval) clearInterval(interval);
  useSync.setState({ phase: "off" });
}

/** 로그아웃할 때: 다음 로그인에서 처음부터 다시 받도록 */
export function resetCursors() {
  for (const t of TABLES) localStorage.removeItem(cursorKey(t));
}
