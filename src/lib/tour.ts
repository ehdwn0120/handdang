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

/** 카카오(다음) 블로그 검색 맨 위 글 — 서버 기능 blog를 거침 (REST 키는 서버에만) */
export type BlogHit = { title: string; contents: string; url: string; blogname: string };
export async function blogTop(query: string): Promise<BlogHit | null> {
  const j = JSON.parse(await callFn("blog", { query }));
  const d = j?.documents?.[0];
  if (!d) return null;
  const txt = (h: string) => new DOMParser().parseFromString(h, "text/html").body.textContent?.trim() ?? "";
  return { title: txt(d.title), contents: txt(d.contents), url: String(d.url), blogname: txt(d.blogname ?? "") };
}
