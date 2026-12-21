// 한국관광공사 관광정보 — Supabase 서버 기능(tour)을 거쳐서 부름 (키는 서버에만)
import { supabase } from "../sync/supabase";

export type TourItem = {
  contentid: string; contenttypeid: string; title: string; addr1?: string; tel?: string;
  mapx: string; mapy: string; firstimage?: string; cat3?: string;
  eventstartdate?: string; eventenddate?: string;
};

/** 우리 서버 기능(Supabase Edge Function) 부르기 → 응답 원문. 실패하면 이유가 담긴 Error */
async function callFn(name: string, body: object): Promise<string> {
  if (!supabase) throw new Error("서버 연결 없음");
  const { data: { session } } = await supabase.auth.getSession();
  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/${name}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: import.meta.env.VITE_SUPABASE_ANON_KEY as string,
      Authorization: `Bearer ${session?.access_token ?? import.meta.env.VITE_SUPABASE_ANON_KEY}`,
    },
    body: JSON.stringify(body),
  });
  const raw = await res.text();
  if (!res.ok) throw new Error(`${res.status} ${reason(raw)}`);
  return raw;
}

/** 관광공사 목록·상세. 실패하면 이유가 담긴 Error를 던짐 (화면에 작게 보여 주려고) */
export async function tour(op: string, params: Record<string, string>): Promise<TourItem[]> {
  if (!supabase) return [];
  // 관광공사 오류는 XML로 와서 원문을 읽어야 이유를 알 수 있음
  const raw = await callFn("tour", { op, params });
  if (raw.trimStart().startsWith("<")) throw new Error(reason(raw));
  let j;
  try { j = JSON.parse(raw); } catch { throw new Error(`알 수 없는 응답: ${raw.slice(0, 80)}`); }
  if (j?.resultCode && j.resultCode !== "0000") throw new Error(`${j.resultCode} ${j.resultMsg ?? ""}`.trim());
  const h = j?.response?.header;
  if (h && h.resultCode && h.resultCode !== "0000") throw new Error(`${h.resultCode} ${h.resultMsg ?? ""}`.trim());
  if (!j?.response) throw new Error(`알 수 없는 응답: ${JSON.stringify(j).slice(0, 80)}`);
  const it = j.response.body?.items?.item;
  // 결과가 없으면 "", 하나면 객체로 옴
  return !it ? [] : Array.isArray(it) ? it : [it];
}

function reason(raw: string) {
  // 관광공사 XML 오류는 returnAuthMsg가 진짜 이유 (errMsg는 보통 'SERVICE ERROR')
  for (const re of [/<returnAuthMsg>([^<]+)/, /"returnAuthMsg"\s*:\s*"([^"]+)"/, /<resultMsg>([^<]+)/, /"(?:resultMsg|msg|message|error)"\s*:\s*"([^"]+)"/, /<errMsg>([^<]+)/]) {
    const m = raw.match(re);
    if (m) return m[1];
  }
  return raw.slice(0, 80);
}

/** 관광공사 사진은 http 주소로 올 때가 있어서 https로 */
export const httpsImg = (u?: string) => (u ? u.replace(/^http:/, "https:") : "");

/** 카카오(다음) 블로그 검색 — 서버 기능 blog를 거침 (REST 키는 서버에만). 같은 검색은 한 번만 */
export type BlogHit = { title: string; contents: string; url: string; blogname: string; thumbnail: string };
const blogCache = new Map<string, Promise<BlogHit[]>>();
export function blogSearch(query: string): Promise<BlogHit[]> {
  if (!blogCache.has(query)) {
    const txt = (h: string) => new DOMParser().parseFromString(h ?? "", "text/html").body.textContent?.trim() ?? "";
    const p = callFn("blog", { query }).then((raw) => (JSON.parse(raw)?.documents ?? []).map((d: Record<string, string>) => ({
      title: txt(d.title), contents: txt(d.contents), url: String(d.url), blogname: txt(d.blogname), thumbnail: httpsImg(d.thumbnail),
    })));
    p.catch(() => blogCache.delete(query)); // 실패는 다음에 다시
    blogCache.set(query, p);
  }
  return blogCache.get(query)!;
}
export const blogTop = (query: string) => blogSearch(query).then((xs) => xs[0] ?? null);

/** 가게 사진: 구글 장소 사진 (서버 기능 gphoto). 이름이 같은 가게일 때만. 한 번 찾은 건 다시 안 부름 */
export type Photo = { uri: string; author: string };
const photoCache = new Map<string, Promise<Photo | null>>();
export function photoFor(name: string, at: { lat: number; lng: number }): Promise<Photo | null> {
  const k = `${name}@${at.lat.toFixed(4)},${at.lng.toFixed(4)}`;
  if (!photoCache.has(k)) {
    const bare = (x: string) => x.replace(/\(.*?\)|\s|본점$/g, "").toLowerCase();
    photoCache.set(k, callFn("gphoto", { name, lat: at.lat, lng: at.lng }).then((raw) => {
      const j = JSON.parse(raw);
      if (!j.found || !j.uri) return null;
      const a = bare(name), b = bare(j.place ?? "");
      return a && b && (a.includes(b) || b.includes(a)) ? { uri: String(j.uri), author: String(j.author ?? "") } : null;
    }).catch((e) => { console.warn("gphoto", e); return null; }));
  }
  return photoCache.get(k)!;
}
