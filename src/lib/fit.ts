// 어디 갈까의 조건: 누구와 · 어떤 날(모두 맞아야 함) + 하고 싶은 것(하나만 맞아도 됨).
// 카카오 분류나 이름에 종류가 분명히 드러난 곳만 고르고, 모르는 것은 권하지 않음
import { create } from "zustand";
import type { Rec } from "../features/Recommend";
import { samePlace, searchKakao, type PoiHit } from "./poi";

export const CONDS = { kid: "아이와", elder: "부모님과", rain: "비 오는 날" } as const;
export const WANTS = { sea: "바다", green: "산과 숲", spa: "온천", past: "역사", art: "박물관과 미술관", market: "시장", try: "체험", view: "전망 좋은 곳" } as const;
export type Cond = keyof typeof CONDS;
export type Want = keyof typeof WANTS;
export type Fit = Cond | Want;
export const FITS: Record<Fit, string> = { ...CONDS, ...WANTS };
const isCond = (f: Fit): f is Cond => f in CONDS;

// 장소 종류. is: 그 조건만 켜도 권할 곳, also: 다른 조건과 겹쳐 골랐을 때 함께 괜찮은 곳 (rain은 실내가 분명할 때만)
const KINDS: { ask: string; re: RegExp; is: Fit[]; also?: Cond[] }[] = [
  { ask: "아쿠아리움", re: /아쿠아리움|수족관/, is: ["kid", "rain"], also: ["elder"] },
  { ask: "과학관", re: /과학관|과학공원/, is: ["kid", "rain", "art", "try"], also: ["elder"] },
  { ask: "박물관", re: /박물관|전시관|기념관/, is: ["rain", "art"], also: ["kid", "elder"] },
  { ask: "미술관", re: /미술관/, is: ["rain", "art"], also: ["kid", "elder"] },
  { ask: "온천", re: /온천|찜질방/, is: ["elder", "rain", "spa"], also: ["kid"] },
  { ask: "동물원", re: /동물원|목장/, is: ["kid", "try"] },
  { ask: "테마파크", re: /테마파크|놀이공원|워터파크|어린이/, is: ["kid", "try"] },
  { ask: "체험", re: /체험/, is: ["kid", "try"], also: ["elder"] },
  { ask: "수목원", re: /수목원|식물원|정원/, is: ["elder", "green"], also: ["kid"] },
  { ask: "한옥마을", re: /한옥마을/, is: ["elder", "past"], also: ["kid"] },
  { ask: "사찰", re: /사찰/, is: ["elder", "past"] },
  { ask: "유적지", re: /고궁|향교|서원|유적|산성$|읍성/, is: ["elder", "past"], also: ["kid"] },
  { ask: "해수욕장", re: /해수욕장|해변/, is: ["sea"], also: ["kid", "elder"] },
  { ask: "항구", re: /항구|포구/, is: ["sea"], also: ["elder"] },
  { ask: "자연휴양림", re: /휴양림|생태공원/, is: ["green"], also: ["kid", "elder"] },
  { ask: "산", re: /(^|[ ,>]|[^부울])산$|오름$|계곡|폭포/, is: ["green"] },
  { ask: "전통시장", re: /시장(?!조사)/, is: ["market"], also: ["elder"] },
  { ask: "전망대", re: /전망대|케이블카/, is: ["view"], also: ["kid", "elder"] },
];
/** 고른 조건에 이 종류가 맞는지 */
function suits(k: (typeof KINDS)[number], on: Fit[]) {
  const conds = on.filter(isCond), wants = on.filter((f) => !isCond(f));
  return conds.every((c) => k.is.includes(c) || k.also?.includes(c)) && (wants.length ? wants : conds).some((f) => k.is.includes(f));
}
/** 켜 둔 '누구와 · 어떤 날'에 이 하고 싶은 것이 있을 수 있는지 (비 오는 날의 바다처럼 없는 것은 못 고르게) */
export const possible = (w: Want, on: Fit[]) => KINDS.some((k) => suits(k, [...on.filter(isCond), w]));

// 누구와 가는지는 잘 안 바뀌니 기억하고, 날씨와 하고 싶은 것은 그날만
const WHO = "handdang-who";
const who = (): Fit[] => (localStorage.getItem(WHO) ?? "").split(",").filter((x): x is Cond => x === "kid" || x === "elder");
export const useFit = create<{ on: Fit[]; toggle: (f: Fit) => void }>((set, get) => ({
  on: who(),
  toggle: (f) => {
    const now = get().on, on = (Object.keys(FITS) as Fit[]).filter((x) => (x === f ? !now.includes(f) : now.includes(x)));
    localStorage.setItem(WHO, on.filter((x) => x === "kid" || x === "elder").join());
    set({ on });
  },
}));
/** "아이와 · 비 오는 날". 셋 이상이면 줄임 */
export const fitName = (on: Fit[]) => (on.length > 2 ? "고른 조건" : on.map((f) => FITS[f]).join(" · "));

/** 빼면 고를 곳이 늘어나는 조건. 하고 싶은 것은 하나만 맞아도 되니, 여럿 가운데 하나를 빼는 것은 소용없음 */
export const loosen = (on: Fit[]) => on.filter((f) => isCond(f) || on.filter((x) => !isCond(x)).length === 1);

const NOT = /음식|식당|카페|숙박|펜션|호텔|리조트|학원|주차|부동산|병원|가구|매표|화장실|쇼핑|협회|사무|기업|문구|판매|정류장|체험학습|키즈풀/;
/** 이 조건에 맞는 근거 낱말과, 맞은 '하고 싶은 것'. 분명하지 않으면 null */
export function fits(on: Fit[], h: PoiHit): { word: string; want?: Want } | null {
  const c = h.poi.category;
  if (NOT.test(c)) return null;
  // 분류가 있으면 분류만 봄 ('온천교회' 같은 이름에 속지 않게). 관광공사는 분류를 주지 않아 이름으로
  const text = c || h.name.replace(/\(.*?\)/g, "").trim();
  const k = KINDS.find((x) => x.re.test(text)); // 가장 먼저 맞는 종류 하나로 봄
  if (!k || !suits(k, on)) return null;
  return { word: text.match(k.re)![0].replace(/^[ ,>]|^.(?=산$)/, ""), want: on.find((f): f is Want => !isCond(f) && k.is.includes(f)) };
}

/** 이 동네에서 조건이 분명한 곳들. 관광공사(사진 있음)가 먼저, 하고 싶은 것이 여럿이면 번갈아 */
export async function fitSpots(on: Fit[], at: { lat: number; lng: number }, radius: number, spots: Rec[]): Promise<Rec[]> {
  const found = await Promise.all(KINDS.filter((k) => suits(k, on)).map((k) => searchKakao(k.ask, at, radius, true).catch(() => [])));
  const out: Rec[] = [], conds = on.filter(isCond).map((f) => FITS[f]).join(" · ");
  const add = (x: Rec) => { const w = fits(on, x.hit); if (w && !out.some((y) => samePlace(y.hit, x.hit))) out.push({ ...x, want: w.want, why: [conds, w.word].filter(Boolean).join(" · ") }); };
  spots.forEach(add);
  for (let i = 0; i < 5; i++) for (const xs of found) if (xs[i]) add({ hit: xs[i] }); // 종류가 골고루 섞이게
  const wants = on.filter((f) => !isCond(f));
  if (wants.length < 2) return out.slice(0, 15);
  const by = wants.map((w) => out.filter((x) => x.want === w));
  return out.flatMap((_, i) => by.flatMap((xs) => xs[i] ?? [])).slice(0, 15);
}
