// 어디 갈까의 조건: 누구와 · 어떤 날(모두 맞아야 함) + 하고 싶은 것(하나만 맞아도 됨).
// 카카오 분류나 이름에 종류가 분명히 드러난 곳만 고르고, 모르는 것은 권하지 않음
import { create } from "zustand";
import type { Rec } from "../features/Recommend";
import { locate } from "../geo/locate";
import { getRegion, pathOf, shortSido } from "../geo/regions";
import { callName } from "./course";
import { distM } from "./here";
import { bareName, samePlace, searchKakao, type PoiHit } from "./poi";

export const CONDS = { kid: "아이와", elder: "부모님과", rain: "비 오는 날" } as const;
export const WANTS = { sea: "바다", green: "산과 숲", spa: "온천", past: "역사", art: "박물관과 미술관", market: "시장", try: "체험", view: "전망 좋은 곳" } as const;
export type Cond = keyof typeof CONDS;
export type Want = keyof typeof WANTS;
export type Fit = Cond | Want;
export const FITS: Record<Fit, string> = { ...CONDS, ...WANTS };
const isCond = (f: Fit): f is Cond => f in CONDS;

const PORT = /항구|포구/;
// 장소 종류. is: 그 조건만 켜도 권할 곳, also: 다른 조건과 겹쳐 골랐을 때 함께 괜찮은 곳 (rain은 실내가 분명할 때만)
const KINDS: { ask: string; re: RegExp; is: Fit[]; also?: Cond[] }[] = [
  { ask: "박물관", re: /박물관|전시관|기념관/, is: ["rain", "art"], also: ["kid", "elder"] },
  { ask: "미술관", re: /미술관/, is: ["rain", "art"], also: ["kid", "elder"] },
  { ask: "아쿠아리움", re: /아쿠아리움|수족관/, is: ["kid", "rain", "try"], also: ["elder"] },
  { ask: "과학관", re: /과학관|과학공원/, is: ["kid", "rain", "art", "try"], also: ["elder"] },
  { ask: "온천", re: /온천|찜질방/, is: ["elder", "rain", "spa"], also: ["kid"] },
  { ask: "실내동물원", re: /실내동물원/, is: ["kid", "rain", "try"] },
  { ask: "동물원", re: /동물원|목장/, is: ["kid", "try"] },
  { ask: "테마파크", re: /테마파크|놀이공원|워터파크|어린이/, is: ["kid", "try"] },
  { ask: "체험", re: /체험/, is: ["kid", "try"], also: ["elder"] },
  { ask: "수목원", re: /수목원|식물원|정원/, is: ["elder", "green"], also: ["kid"] },
  { ask: "한옥마을", re: /한옥마을/, is: ["elder", "past"], also: ["kid"] },
  { ask: "사찰", re: /사찰/, is: ["elder", "past"] },
  { ask: "문화유적", re: /문화유적|릉,묘|왕릉|탑,비석/, is: ["elder", "past"], also: ["kid"] },
  { ask: "산성", re: /산성|성곽|읍성/, is: ["past"], also: ["kid"] },
  { ask: "유적지", re: /고궁|향교|서원|유적/, is: ["elder", "past"], also: ["kid"] },
  { ask: "해수욕장", re: /해수욕장|해변/, is: ["sea"], also: ["kid", "elder"] },
  { ask: "항구", re: PORT, is: ["sea"], also: ["elder"] },
  { ask: "자연휴양림", re: /휴양림|생태공원/, is: ["green"], also: ["kid", "elder"] },
  { ask: "폭포", re: /폭포/, is: ["green"] },
  { ask: "산", re: /(^|[ ,>]|[^부울])산$|오름$|산봉우리|국립공원/, is: ["green"] },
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
/** 하나를 켜거나 끔 (늘 표에 적힌 차례대로) */
export const flip = (now: Fit[], f: Fit) => (Object.keys(FITS) as Fit[]).filter((x) => (x === f ? !now.includes(f) : now.includes(x)));
export const useFit = create<{ on: Fit[]; set: (on: Fit[]) => void; toggle: (f: Fit) => void }>((set, get) => ({
  on: who(),
  toggle: (f) => get().set(flip(get().on, f)),
  set: (on) => {
    localStorage.setItem(WHO, on.filter((x) => x === "kid" || x === "elder").join());
    set({ on });
  },
}));
/** "아이와 · 비 오는 날". 셋 이상이면 줄임 */
export const fitName = (on: Fit[]) => (on.length > 2 ? "고른 조건" : on.map((f) => FITS[f]).join(" · "));

/** 빼면 고를 곳이 늘어나는 조건. 하고 싶은 것은 하나만 맞아도 되니, 여럿 가운데 하나를 빼는 것은 소용없음 */
export const loosen = (on: Fit[]) => on.filter((f) => isCond(f) || on.filter((x) => !isCond(x)).length === 1);

const NOT = /음식|식당|카페|숙박|펜션|호텔|리조트|학원|주차|부동산|병원|가구|매표|화장실|쇼핑|협회|사무|기업|문구|판매|정류장|체험학습|키즈풀/;
/** 이름으로 거르는 곳: 못 들어가는 곳, 장사용 시장, 큰 시설의 사무·부속 건물, 놀러 갈 자리가 아닌 곳 */
const SKIP = /휴관|폐쇄|폐업|폐관|휴업|예정|공사 ?중|도매|경매|축산|협동조합|상인회|활성화구역|연구동|행정동|수장고|분기점|주차장|입구$|추모|위령|희생자|잃어버린|현충|주둔|옛터|생가지|유래비|기념[탑비]$|카페$|(연화|공덕|계)경$/;
/** 이 조건에 맞는 근거 낱말과, 맞은 '하고 싶은 것'. 분명하지 않으면 null */
export function fits(on: Fit[], h: PoiHit): { word: string; want?: Want } | null {
  const c = h.poi.category;
  // 카카오는 말풍선 앞쪽이 큰 분류 (상호에 "한옥마을"이 든 음식점 거르기)
  if (NOT.test(c) || SKIP.test(h.name) || (h.poi.source === "kakao" && NOT.test(h.caption?.split(" · ")[0] ?? ""))) return null;
  // 분류가 있으면 분류만 봄 ('온천교회' 같은 이름에 속지 않게). 관광공사는 분류를 주지 않아 이름으로
  const text = c || h.name.replace(/\(.*?\)/g, "").trim();
  const k = KINDS.find((x) => x.re.test(text)); // 가장 먼저 맞는 종류 하나로 봄
  if (!k || !suits(k, on)) return null;
  return { word: text.match(k.re)![0].replace(/^[ ,>]|^.(?=산$)/, ""), want: on.find((f): f is Want => !isCond(f) && k.is.includes(f)) };
}

const JEJU: Record<string, string> = { "KR-50N": "제주시", "KR-50E": "제주 성산", "KR-50S": "서귀포", "KR-50W": "제주 애월" }; // 여행 구역마다 카카오가 아는 이름
/** 카카오에 물을 동네 이름: 경주, 수원 장안구, 대전 중구 */
function askName(code: string) {
  const r = getRegion(code)!;
  if (JEJU[code]) return JEJU[code];
  if (r.level === 1) return shortSido(r.name);
  const n = callName(code), sido = shortSido(getRegion(r.parent)?.name ?? "");
  // 다른 시·도에도 있는 이름은 시·도까지 (구 이름, 고성, 광주)
  return /^\S+구$|^고성$|^광주$/.test(n) ? `${sido === "전남·광주" ? "광주" : sido} ${n}` : n;
}
/** 큰 시설과 그 안의 건물 ("국립중앙과학관 창의나래관"). 이름의 첫 낱말이 같고 가까우면 한곳으로 봄 */
const sameSite = (a: PoiHit, b: PoiHit, land: string) => {
  const [x, y] = [a, b].map((h) => h.name.split(" ")[0]);
  return x === y && x.length > 2 && !land.includes(x) && distM(a, b) < 1500;
};

const TOP = "가볼만한곳";
/** 이 동네에서 조건이 분명한 곳들. 많이 찾는 곳과 관광공사가 먼저, 고른 조건에 꼭 맞는 종류일수록 앞으로 */
export async function fitSpots(on: Fit[], code: string, at: { lat: number; lng: number }, radius: number, spots: Rec[]): Promise<Rec[]> {
  const kinds = KINDS.filter((k) => suits(k, on)), conds = on.filter(isCond);
  // 시·군·구는 이름으로 찾아야 유명한 곳이 나옴. 읍·면·동과, 이름 하나로 묶이지 않는 제주 동·서쪽은 가운데에서 둘러봄
  const land = askName(code), named = getRegion(code)!.level < 3;
  const ask = (q: string) => (named && !(/^KR-50[EW]$/.test(code) && q !== TOP) ? searchKakao(`${land} ${q}`) : searchKakao(q, at, radius, true)).catch(() => []);
  const [top, ...found] = await Promise.all([named ? ask(TOP) : [], ...kinds.map((k) => ask(k.ask))]);
  const here = async (h: PoiHit) => pathOf((await locate(h.lng, h.lat, "KR").catch(() => null)) ?? "").includes(code);

  const out: Rec[] = [], all: Rec[] = [...top.map((hit) => ({ hit })), ...spots];
  for (let i = 0; i < 15; i++) for (const xs of found) if (xs[i]) all.push({ hit: xs[i] }); // 종류가 골고루 섞이게
  const n = new Map<string, number>(); // 종류마다 다섯 곳까지
  for (const x of all) {
    const w = fits(on, x.hit);
    if (!w || (named && !(await here(x.hit)))) continue;
    const i = out.findIndex((y) => samePlace(y.hit, x.hit) || sameSite(y.hit, x.hit, land));
    const rec: Rec = { ...x, want: w.want, why: [conds.map((f) => FITS[f]).join(" · "), w.word].filter(Boolean).join(" · ") };
    if (i >= 0) { // 부속 건물이 먼저 나왔으면 본래 이름으로, 사진은 있는 쪽 것을
      if (bareName(x.hit.name).length < bareName(out[i].hit.name).length && !out[i].img) out[i] = rec;
      else if (x.img && !out[i].img) out[i] = { ...out[i], img: x.img };
      continue;
    }
    if ((n.get(w.word) ?? 0) >= 5) continue;
    n.set(w.word, (n.get(w.word) ?? 0) + 1);
    out.push(rec);
  }
  const sea = out.some((x) => x.want === "sea" && !PORT.test(x.why ?? "")); // 해변이 없는 동네의 포구는 강나루
  const exact = (x: Rec) => { const k = KINDS.find((y) => y.re.test(x.why ?? "")); return conds.filter((c) => k?.is.includes(c)).length; };
  const good = out.filter((x) => sea || !PORT.test(x.why ?? "")).sort((a, b) => exact(b) - exact(a));
  const wants = on.filter((f) => !isCond(f));
  if (wants.length < 2) return good.slice(0, 15);
  const by = wants.map((w) => good.filter((x) => x.want === w));
  return good.flatMap((_, i) => by.flatMap((xs) => xs[i] ?? [])).slice(0, 15);
}
