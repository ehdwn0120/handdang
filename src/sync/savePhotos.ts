// 우리 팀 사진을 한 번에 이 폰으로. 스토어 앱은 사진첩에 한 장씩, 브라우저는 압축 파일로
import { create } from "zustand";
import { db } from "../data/db";
import { isApp, saveFile } from "../lib/native";
import { fullUrl } from "./sync";

/** null 이면 안 하는 중. stop 을 켜면 지금 장까지만 */
export const useSaving = create<{ at: number; all: number; stop: boolean } | { at: null }>(() => ({ at: null }));
export const stopSaving = () => useSaving.setState({ stop: true });

/** 지우지 않은 우리 팀 사진. 오래된 여행부터 */
export async function teamPhotos() {
  const trips = new Map((await db.trips.toArray()).filter((t) => !t.deletedAt).map((t) => [t.id, t]));
  return (await db.media.where("kind").equals("photo").toArray())
    .filter((m) => !m.deletedAt && m.tripId && trips.has(m.tripId))
    .map((m) => ({ id: m.id, bytes: m.bytes ?? 0, sort: m.sort, trip: trips.get(m.tripId!)! }))
    .sort((a, b) => (a.trip.startDate ?? "").localeCompare(b.trip.startDate ?? "") || a.trip.id.localeCompare(b.trip.id) || a.sort - b.sort);
}

const PART = 100 * 1024 ** 2; // 압축 파일 하나의 크기. 더 크면 폰의 메모리가 모자랄 수 있음
/** 저장한 장수와 못 받은 장수 */
export async function savePhotos(list: Awaited<ReturnType<typeof teamPhotos>>) {
  const { zipSync } = await import("fflate");
  useSaving.setState({ at: 0, all: list.length, stop: false });
  let files: Record<string, Uint8Array> = {}, size = 0, part = 0, saved = 0, failed = 0;
  const flush = async (last: boolean) => {
    if (!size) return;
    const zip = new Blob([zipSync(files, { level: 0 }) as BlobPart], { type: "application/zip" });
    files = {}; size = 0; part++;
    await saveFile(zip, `handdang-photos${last && part === 1 ? "" : `-${part}`}.zip`);
  };
  const nth = new Map<string, number>();
  try {
    for (const [i, m] of list.entries()) {
      const s = useSaving.getState();
      if (s.at === null || s.stop) break;
      useSaving.setState({ at: i + 1 });
      const n = (nth.get(m.trip.id) ?? 0) + 1;
      nth.set(m.trip.id, n);
      const f = await full(m.id);
      if (!f) { failed++; if (!navigator.onLine) break; continue; }
      const name = `${[m.trip.startDate, m.trip.title].filter(Boolean).join(" ").replace(/[\\/:*?"<>|\n]/g, " ").trim().slice(0, 60)} ${n}.${f.type === "image/webp" ? "webp" : "jpg"}`;
      if (isApp) { if (!await saveFile(f, name)) throw new Error("이 폰은 안드로이드가 오래돼서 한 번에 저장할 수 없어요"); }
      else {
        // 같은 날 같은 제목의 여행이 둘이면 이름이 겹침
        files[files[name] ? name.replace(/(\.\w+)$/, ` (${m.id.slice(0, 4)})$1`) : name] = new Uint8Array(await f.arrayBuffer());
        size += f.size;
        if (size >= PART) await flush(false);
      }
      saved++;
    }
    await flush(true);
    return { saved, failed };
  } finally { useSaving.setState({ at: null }); }
}

/** 원본. 아직 안 올라간 사진은 이 폰에서, 나머지는 서버에서 */
async function full(id: string): Promise<Blob | null> {
  const here = (await db.blobs.get(id))?.full;
  if (here) return here;
  try {
    const url = await fullUrl(id);
    // 화면에 띄우느라 저장된 답에는 다른 사이트 허락이 안 적혀 있어서 새로 받음
    const r = url ? await fetch(url, { cache: "no-store" }) : null;
    return r?.ok ? await r.blob() : null;
  } catch { return null; }
}
