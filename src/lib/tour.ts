// 한국관광공사 관광정보 — Supabase 서버 기능(tour)을 거쳐서 부름 (키는 서버에만)
import { supabase } from "../sync/supabase";
import { squash } from "./poi";

export type TourItem = {
  contentid: string; contenttypeid: string; title: string; addr1?: string; tel?: string;
  mapx: string; mapy: string; firstimage?: string; cat3?: string;
  eventstartdate?: string; eventenddate?: string;
};

/** 우리 서버 기능(Supabase Edge Function) 부르기 → 응답 원문. 실패하면 이유가 담긴 Error */
export async function callFn(name: string, body: object): Promise<string> {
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
const DAY = 864e5;
/** 성공한 관광공사 결과는 폰에 하루 저장 (같은 요청이면 바로) */
export async function tour(op: string, params: Record<string, string>): Promise<TourItem[]> {
  if (!supabase) return [];
  const k = `handdang-tour:${op}:${JSON.stringify(params)}`;
  try {
    const c = JSON.parse(localStorage.getItem(k) ?? "null");
    if (c && Date.now() - c.t < DAY) return c.v;
  } catch { /* 깨진 저장값은 무시하고 새로 받기 */ }
  const v = await tourFetch(op, params);
  try { localStorage.setItem(k, JSON.stringify({ t: Date.now(), v })); } catch { pruneTour(); }
  return v;
}

/** 관광공사 저장분 비우기 (old=true면 하루 지난 것만). 저장 공간이 차면 전부 */
function pruneTour(old = false) {
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith("handdang-tour:")) continue;
    if (old) { try { if (Date.now() - JSON.parse(localStorage.getItem(key)!).t < DAY) continue; } catch { /* 깨진 값은 지움 */ } }
    localStorage.removeItem(key);
  }
}
pruneTour(true);

async function tourFetch(op: string, params: Record<string, string>): Promise<TourItem[]> {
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
export type BlogHit = { title: string; contents: string; url: string; blogname: string; thumbnail: string; datetime?: string };
const blogCache = new Map<string, Promise<BlogHit[]>>();
export function blogSearch(query: string): Promise<BlogHit[]> {
  if (!blogCache.has(query)) {
    const txt = (h: string) => new DOMParser().parseFromString(h ?? "", "text/html").body.textContent?.trim() ?? "";
    const p = callFn("blog", { query }).then((raw) => (JSON.parse(raw)?.documents ?? []).map((d: Record<string, string>) => ({
      title: txt(d.title), contents: txt(d.contents), url: String(d.url), blogname: txt(d.blogname), thumbnail: httpsImg(d.thumbnail), datetime: d.datetime,
    })));
    p.catch(() => blogCache.delete(query)); // 실패는 다음에 다시
    blogCache.set(query, p);
  }
  return blogCache.get(query)!;
}

/** 이 가게를 다룬 글인지: 제목에 가게 이름이 있어야 함 (다른 곳 후기에 잠깐 나온 경우 막기). 지점이면 그 지점 이름도 */
function isAbout(d: BlogHit, name: string) {
  const m = name.match(/^(.+)\s(\S+)점$/), branch = m && m[2] !== "본" ? m[2] : "";
  return squash(d.title).includes(squash(m?.[1] ?? name)) && squash(d.title + d.contents).includes(branch);
}
export const blogTop = (query: string, name: string) => blogSearch(query).then((xs) => xs.find((d) => isAbout(d, name)) ?? null);

/** 블로그 후기에서 주차·예약을 찾아 정해진 짧은 말로 (글을 그대로 옮기지 않음). 앞에 있는 규칙이 먼저 */
export type Say = { text: string; url: string; year: string };
const SAY: Record<"주차" | "예약", [RegExp, string][]> = {
  주차: [
    [/주차\s?걱정\s?(없|안|노)/, "주차 자리가 넉넉하대요"],
    [/주차[^.!?\d]{0,12}(불가|안\s?[돼되]|없|어렵|어려|힘들|협소|좁)/, "주차가 어렵대요"],
    [/주차[^.!?]{0,12}(넉넉|넓(?!지)|널널|여유)/, "주차 자리가 넉넉하대요"],
    [/주차[^.!?]{0,20}(가능(?!\s?(한지|한가|여부|\?))|있(?!는지|나|을까))/, "주차할 수 있대요"],
  ],
  예약: [
    [/예약[^.!?]{0,8}(불가|안\s?[돼되받])/, "예약은 안 받는대요"],
    [/예약\s?(은\s?)?필수/, "예약이 필수래요"],
    [/캐치\s?테이블/, "캐치테이블로 예약할 수 있대요"],
    [/네이버\s?예약(?!\s?(없|안))/, "네이버로 예약할 수 있대요"],
    [/전화\s?예약(?!\s?(없|안))/, "전화로 예약할 수 있대요"],
    [/예약\s?(도\s?)?가능(?!\s?(한지|한가|여부|\?))/, "예약할 수 있대요"],
  ],
};
// 근처에 이런 말이 있으면 가게가 아니라 함께 들른 다른 곳 이야기일 수 있어서 안 씀
const ELSEWHERE = /레이싱|카트|체험|입장|예매|숙소|숙박|펜션|호텔|리조트|렌터카|렌트카|투어|티켓|골프|박물관|테마파크/;
export async function blogSays(name: string, area: string, word: "주차" | "예약"): Promise<Say | null> {
  const hits: Say[] = [];
  for (const d of await blogSearch(`${area} ${name} ${word}`.trim().slice(0, 100))) {
    if (!isAbout(d, name)) continue;
    for (const [re, text] of SAY[word]) {
      const m = re.exec(d.contents);
      if (!m) continue;
      if (!ELSEWHERE.test(d.contents.slice(Math.max(0, m.index - 60), m.index + 60))) hits.push({ text, url: d.url, year: d.datetime?.slice(0, 4) ?? "" });
      break;
    }
  }
  // 글마다 된다·안 된다가 다르면 믿기 어려우니 안 보여 줌
  const no = (h: Say) => /어렵|안 받/.test(h.text);
  return hits.length && hits.every((h) => no(h) === no(hits[0])) ? hits[0] : null;
}

/** 가게 사진: 다음 이미지 검색 (서버 기능 blog, kind=image). 한 번 찾은 건 다시 안 부름
 *  1순위 카카오맵 사진, 없으면 가로이고 너비 400px 넘는 사진만 (영수증·메뉴판은 대개 세로라 걸러짐) */
export type Photo = { uri: string; site: string };
type ImgDoc = { thumbnail_url: string; image_url: string; width: number; height: number; display_sitename: string; doc_url: string };
const photoCache = new Map<string, Promise<Photo | null>>();

/** 사진이 실제로 열리는지 미리 불러 봄 */
const loads = (u: string) => new Promise<boolean>((res) => { const i = new Image(); i.onload = () => res(i.naturalWidth > 1); i.onerror = () => res(false); i.src = u; });

export function photoFor(name: string, area: string): Promise<Photo | null> {
  const query = `${area} ${name}`.trim();
  if (!photoCache.has(query)) {
    photoCache.set(query, callFn("blog", { query, kind: "image" }).then(async (raw) => {
      const docs: ImgDoc[] = JSON.parse(raw)?.documents ?? [];
      const kakao = docs.find((d) => /카카오맵|kakaomap/i.test(d.display_sitename) || /map\.kakao\.com/.test(d.doc_url));
      const wide = docs.find((d) => d.width >= 400 && d.width >= d.height);
      const d = kakao ?? wide;
      if (!d) return null;
      // 원본은 블로그가 외부 표시를 막는 경우가 많아 카카오(다음) 사진 서버를 거쳐 크게, 안 되면 카카오가 만든 작은 사진
      const big = `https://img1.daumcdn.net/thumb/R640x0/?fname=${encodeURIComponent(httpsImg(d.image_url))}`;
      const uri = (await loads(big)) ? big : httpsImg(d.thumbnail_url);
      return uri ? { uri, site: d.display_sitename || "다음 검색" } : null;
    }).catch((e) => { console.warn("photo", e); return null; }));
  }
  return photoCache.get(query)!;
}
