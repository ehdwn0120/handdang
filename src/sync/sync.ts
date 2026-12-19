// 두 휴대폰 동기화.
// 이 기기의 IndexedDB가 먼저(오프라인에서도 기록 가능), 서버는 둘이 나눠 갖는 사본.
//  1) 사진 파일 올리기 → 2) 바뀐 행 올리기(push) → 3) 서버에서 그 뒤로 바뀐 행 받기(pull)
// 같은 행을 둘이 고치면 updatedAt이 더 나중인 쪽이 남음 (서버 트리거 keep_newest도 같은 규칙).
import { create } from "zustand";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { db, setLocalWriteListener, withRemote, type PhotoBlob } from "../data/db";
import { supabase } from "./supabase";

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

let member = false;
/** members에 없는 계정이면 아무것도 올리거나 받지 않음 (RLS가 막지만, 화면에 이유를 보여 주려고) */
async function checkMember() {
  if (member) return;
  const { data: u } = await supabase!.auth.getSession();
  const { data, error } = await supabase!.from("members").select("user_id").eq("user_id", u.session?.user.id ?? "");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("이 계정은 아직 등록되지 않았어요. Supabase에서 members에 추가해 주세요.");
  member = true;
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
export const photoPath = (mediaId: string) => `${mediaId}.jpg`;
export const thumbPath = (mediaId: string) => `${mediaId}_t.jpg`;

async function uploadPhotos() {
  const pending: PhotoBlob[] = await db.blobs.where("uploaded").equals(0).toArray();
  for (const b of pending) {
    const m = await db.media.get(b.id);
    if (!m) continue; // 저장 안 한 초안 사진
    if (m.deletedAt) { await db.blobs.delete(b.id); continue; }
    const store = supabase!.storage.from("photos");
    const opts = { contentType: "image/jpeg", upsert: true, cacheControl: "31536000" };
    if (b.full) {
      const r = await store.upload(photoPath(b.id), b.full, opts);
      if (r.error) throw new Error(`사진 올리기 실패: ${r.error.message}`);
    }
    const r2 = await store.upload(thumbPath(b.id), b.thumb, opts);
    if (r2.error) throw new Error(`사진 올리기 실패: ${r2.error.message}`);
    await db.blobs.update(b.id, { uploaded: 1, full: null });
  }
}

const signed = new Map<string, { url: string; exp: number }>();
/** 이 기기에 없는 사진은 서버에서 잠깐 쓸 수 있는 주소(1시간)를 받아서 보여 줌 */
export async function signedUrl(path: string): Promise<string | null> {
  if (!supabase) return null;
  const hit = signed.get(path);
  if (hit && hit.exp > Date.now()) return hit.url;
  const { data, error } = await supabase.storage.from("photos").createSignedUrl(path, 3600);
  if (error || !data) return null;
  signed.set(path, { url: data.signedUrl, exp: Date.now() + 50 * 60_000 });
  return data.signedUrl;
}

/** 썸네일은 받아서 이 기기에 저장해 둠 (오프라인에서도 보이게) */
export async function fetchThumb(mediaId: string): Promise<Blob | null> {
  const url = await signedUrl(thumbPath(mediaId));
  if (!url) return null;
  const res = await fetch(url).catch(() => null);
  if (!res?.ok) return null;
  const blob = await res.blob();
  await db.blobs.put({ id: mediaId, thumb: blob, full: null, uploaded: 1 });
  return blob;
}

export async function photoUsage(): Promise<number | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("photo_usage");
  return error ? null : Number(data);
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
  member = false;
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
