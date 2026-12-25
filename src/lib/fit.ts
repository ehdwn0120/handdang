// 어디 갈까의 조건: 누구와 · 날씨 + 하고 싶은 것(하나만 맞아도 됨).
// 계절은 날짜를 보고 늘 반영. 카카오 분류나 이름에 종류가 분명히 드러난 곳만 고르고, 모르는 것은 권하지 않음
import { create } from "zustand";
import type { Rec } from "../features/Recommend";
import { locate } from "../geo/locate";
import { getRegion, partsOf, pathOf, shortSido } from "../geo/regions";
import { callName } from "./course";
import { distM } from "./here";
import { bareName, samePlace, searchKakao, type PoiHit } from "./poi";

export const WHO = { couple: "연인과", kid: "아이와", elder: "부모님과", friend: "친구와", family: "온 가족과" } as const;
export const SKY = { rain: "비 오는 날", hot: "더운 날", cold: "추운 날" } as const;
export const WANTS = { sea: "바다", green: "산과 숲", spa: "온천", past: "역사", art: "전시", market: "시장", try: "체험", view: "전망", street: "거리 산책", drive: "드라이브" } as const;
export type Who = keyof typeof WHO;
export type Sky = keyof typeof SKY;
type Cond = Who | Sky;
export type Want = keyof typeof WANTS;
export type Fit = Cond | Want;
export const FITS: Record<Fit, string> = { ...WHO, ...SKY, ...WANTS };
const isCond = (f: Fit): f is Cond => f in WHO || f in SKY;
/** 꼭 지켜야 하는 조건. 나머지(연인·친구·더위·추위)는 어울리는 곳을 앞으로 보내기만 함 */
const HARD: Fit[] = ["kid", "elder", "rain"];
/** 온 가족 = 아이도 부모님도 */
const condsOf = (on: Fit[]) => on.filter(isCond).flatMap((c): Cond[] => (c === "family" ? ["kid", "elder"] : [c]));

const PORT = /항구|포구/;
// 장소 종류. is: 그 조건에 꼭 맞는 곳, also: 그 조건에도 괜찮은 곳 (rain은 실내가 분명할 때만), no: 그 날씨에는 권하지 않음, m: 이 달에만 권함
type Kind = { ask: string; re: RegExp; is: Fit[]; also?: Cond[]; no?: Sky[]; m?: number[]; name?: RegExp };
const WINTER = [12, 1, 2];
const KINDS: Kind[] = [
  { ask: "박물관", re: /박물관|전시관|기념관/, is: ["rain", "art"], also: ["kid", "elder", "hot", "cold"] },
  { ask: "미술관", re: /미술관/, is: ["rain", "art", "couple"], also: ["kid", "elder", "hot", "cold"] },
  { ask: "아쿠아리움", re: /아쿠아리움|수족관/, is: ["kid", "rain", "try"], also: ["elder", "couple", "hot", "cold"] },
  { ask: "과학관", re: /과학관|과학공원/, is: ["kid", "rain", "art", "try"], also: ["elder", "hot", "cold"] },
  { ask: "온천", re: /온천/, is: ["elder", "rain", "spa", "cold"], also: ["kid", "couple"], no: ["hot"] },
  { ask: "찜질방", re: /찜질방/, name: /찜질|가마|한증/, is: [], also: ["cold", "elder", "friend", "rain"], no: ["hot"] },
  { ask: "눈썰매장", re: /눈썰매장/, is: ["kid", "cold", "try", "friend"], m: WINTER },
  { ask: "스키장", re: /스키장$/, is: ["cold", "try", "friend"], m: WINTER },
  { ask: "워터파크", re: /워터테마파크|워터파크/, is: ["hot", "kid", "try", "friend"], no: ["cold"], m: [6, 7, 8, 9] },
  { ask: "실내동물원", re: /실내동물원/, is: ["kid", "rain", "try"], also: ["hot", "cold"] },
  { ask: "동물원", re: /동물원|목장/, is: ["kid", "try"] },
  { ask: "테마파크", re: /테마파크|놀이공원|어린이/, is: ["kid", "try", "friend"] },
  { ask: "체험", re: /체험/, is: ["kid", "try", "friend"], also: ["elder"] },
  { ask: "공방", re: /공예/, name: /공방/, is: ["couple", "try"], also: ["friend", "rain"] },
  { ask: "수목원", re: /수목원|식물원|정원/, is: ["elder", "green", "couple"], also: ["kid"] },
  { ask: "한옥마을", re: /한옥마을/, is: ["elder", "past", "street", "couple"], also: ["kid"] },
  { ask: "사찰", re: /사찰/, is: ["elder", "past"] },
  { ask: "문화유적", re: /문화유적|릉,묘|왕릉|탑,비석/, is: ["elder", "past"], also: ["kid"] },
  { ask: "산성", re: /산성|성곽|읍성/, is: ["past"], also: ["kid"] },
  { ask: "유적지", re: /고궁|향교|서원|유적/, is: ["elder", "past"], also: ["kid"] },
  { ask: "테마거리", re: /테마거리$|카페거리$/, is: ["street", "couple", "friend"], also: ["elder"] },
  { ask: "드라이브코스", re: /드라이브코스/, is: ["drive", "couple", "friend"], also: ["kid", "elder", "hot", "cold"] },
  { ask: "유람선", re: /유람선/, is: ["couple", "elder"], also: ["kid"] },
  { ask: "해수욕장", re: /해수욕장|해변/, is: ["sea", "hot"], also: ["kid", "elder"] },
  { ask: "항구", re: PORT, is: ["sea"], also: ["elder"] },
  { ask: "계곡", re: /계곡/, name: /계곡/, is: ["hot", "green"], m: [5, 6, 7, 8, 9, 10] }, // 이름 모를 골짜기는 뺌
  { ask: "동굴", re: /동굴/, is: ["hot"], also: ["kid"] },
  { ask: "자연휴양림", re: /휴양림|생태공원/, is: ["green"], also: ["kid", "elder"] },
  { ask: "폭포", re: /폭포/, is: ["green"] },
  { ask: "산", re: /(^|[ ,>]|[^부울])산$|오름$|산봉우리|국립공원/, is: ["green"], no: ["hot"] },
  { ask: "전통시장", re: /시장(?!조사)/, is: ["market", "friend"], also: ["elder"] },
  { ask: "전망대", re: /전망대|케이블카/, is: ["view", "couple"], also: ["kid", "elder"] },
];
/** 고른 조건에 이 종류가 맞는지. m: 가는 달 (0이면 달을 따지지 않음) */
function suits(k: Kind, on: Fit[], m: number) {
  const conds = condsOf(on), wants = on.filter((f) => !isCond(f));
  if ((m && k.m && !k.m.includes(m)) || !conds.every((c) => !HARD.includes(c) || k.is.includes(c) || k.also?.includes(c))) return false;
  if (wants.length) return wants.some((f) => k.is.includes(f)); // 직접 고른 것은 날씨에 안 어울려도 보여 줌 (뒤로 감)
  return !conds.some((c) => k.no?.includes(c as Sky)) && conds.some((c) => k.is.includes(c) || (c in SKY && k.also?.includes(c)));
}
/** 꼭 맞으면 2, 괜찮으면 1, 안 어울리면 -2 */
const score = (k: Kind, on: Fit[]) => condsOf(on).reduce((n, c) => n + (k.is.includes(c) ? 2 : k.also?.includes(c) ? 1 : k.no?.includes(c as Sky) ? -2 : 0), 0);
/** 고른 '누구와 · 날씨 · 달'에 이 하고 싶은 것이 있을 수 있는지 (비 오는 날의 바다처럼 없는 것은 못 고르게) */
export const possible = (w: Want, on: Fit[], m = 0) => KINDS.some((k) => suits(k, [...on.filter(isCond), w], m));

// 계절: 날짜만 보고 늘 반영. ok: 그 계절 이유가 말이 되는 분류만 (벚꽃 검색에 섞이는 해변·박물관 거르기)
const SEASON: { m: number[]; ask: string; ok: RegExp; say: string }[] = [
  { m: [3, 4], ask: "벚꽃 명소", ok: /공원|하천|수목원|거리|유적|저수지|연못|호수|섬|산성|릉,묘|사찰/, say: "벚꽃 보기 좋은 때" },
  { m: [3, 4], ask: "유채꽃", ok: /공원|하천|유적|산|섬|관광,명소$/, say: "유채꽃 보기 좋은 때" },
  { m: [5, 6], ask: "수목원", ok: /수목원/, say: "꽃과 나무 보기 좋은 때" },
  { m: [6], ask: "수국", ok: /수목원|공원|관광,명소$/, say: "수국 보기 좋은 때" },
  { m: [7, 8], ask: "계곡", ok: /계곡/, say: "계곡에서 쉬기 좋은 때" },
  { m: [7, 8], ask: "해수욕장", ok: /해수욕장/, say: "바다에서 놀기 좋은 때" },
  { m: [9, 10, 11], ask: "억새", ok: /오름|산|공원|관광,명소$/, say: "억새 보기 좋은 때" },
  { m: [10, 11], ask: "단풍 명소", ok: /산|사찰|휴양림|수목원|숲|계곡|도보여행/, say: "단풍 보기 좋은 때" },
  { m: [12, 1], ask: "해돋이 명소", ok: /해변|오름|전망대|항구/, say: "해돋이 보기 좋은 때" },
  { m: WINTER, ask: "온천", ok: /온천/, say: "따뜻하게 쉬기 좋은 때" },
  { m: WINTER, ask: "눈썰매장", ok: /눈썰매장/, say: "눈썰매 타기 좋은 때" },
  { m: WINTER, ask: "스키장", ok: /스키장$/, say: "스키 타기 좋은 때" },
];
/** 조건 없이 볼 때도: 철이 아닌 곳(겨울 계곡, 여름 눈썰매장)은 빼고, 이 달에 좋은 곳 셋을 앞에 */
export const inSeason = (season: Rec[], spots: Rec[], m: number): Rec[] => {
  const top = season.slice(0, 3);
  return [...top, ...spots.filter((x) => !top.some((y) => samePlace(y.hit, x.hit)) && !KINDS.some((k) => k.m && !k.m.includes(m) && k.re.test(x.hit.poi.category || x.hit.name)))];
};
export const monthOf = (date: string) => Number(date.slice(5, 7));

// 누구와 가는지는 잘 안 바뀌니 기억하고, 날씨와 하고 싶은 것은 그날만
const KEY = "handdang-who";
const who = (): Fit[] => { const w = localStorage.getItem(KEY) ?? ""; return w === "kid,elder" ? ["family"] : w in WHO ? [w as Who] : []; }; // 예전에는 둘을 함께 적었음
/** 하나를 켜거나 끔 (늘 표에 적힌 차례대로) */
export const flip = (now: Fit[], f: Fit) => (Object.keys(FITS) as Fit[]).filter((x) => (x === f ? !now.includes(f) : now.includes(x)));
export const useFit = create<{ on: Fit[]; set: (on: Fit[]) => void; toggle: (f: Fit) => void }>((set, get) => ({
  on: who(),
  toggle: (f) => get().set(flip(get().on, f)),
  set: (on) => {
    localStorage.setItem(KEY, on.find((x) => x in WHO) ?? "");
    set({ on });
  },
}));
/** "아이와 · 비 오는 날". 셋 이상이면 줄임 */
export const fitName = (on: Fit[]) => (on.length > 2 ? "고른 조건" : on.map((f) => FITS[f]).join(" · "));

/** 빼면 고를 곳이 늘어나는 조건. 하고 싶은 것은 하나만 맞아도 되니, 여럿 가운데 하나를 빼는 것은 소용없음 */
export const loosen = (on: Fit[]) => {
  const wants = on.filter((x) => !isCond(x)).length;
  return on.filter((f) => (isCond(f) ? !wants || f === "family" || HARD.includes(f) : wants === 1));
};

const NOT = /음식|식당|카페(?!거리)|숙박|펜션|호텔|리조트|학원|주차|부동산|병원|가구|매표|화장실|쇼핑|협회|사무|기업|문구|판매|정류장|체험학습|키즈풀/;
/** 이름으로 거르는 곳: 못 들어가는 곳, 장사용 시장, 큰 시설의 사무·부속 건물, 놀러 갈 자리가 아닌 곳 */
const SKIP = /휴관|폐쇄|폐업|폐관|휴업|예정|공사 ?중|도매|경매|축산|협동조합|상인회|활성화구역|연구동|행정동|수장고|분기점|주차장|입구$|추모|위령|희생자|잃어버린|현충|주둔|옛터|생가지|유래비|기념[탑비]$|카페$|민박|(연화|공덕|계)경$/;
/** 이름에 꽃이 든 길은 그 철에만 */
const BLOOM: [RegExp, number[]][] = [[/벚꽃|유채/, [3, 4]], [/수국/, [6, 7]], [/코스모스|억새|핑크뮬리|국화/, [9, 10, 11]]];
const bad = (h: PoiHit, m = 0) => (m > 0 && BLOOM.some(([re, ms]) => re.test(h.name) && !ms.includes(m))) || NOT.test(h.poi.category) || SKIP.test(h.name) || (h.poi.source === "kakao" && NOT.test(h.caption?.split(" · ")[0] ?? "")); // 카카오는 말풍선 앞쪽이 큰 분류 (상호에 "한옥마을"이 든 음식점 거르기)
/** 이 조건에 맞는 근거 낱말과, 맞은 '하고 싶은 것'. 분명하지 않으면 null */
export function fits(on: Fit[], h: PoiHit, m = 0): { word: string; want?: Want; kind: Kind } | null {
  if (bad(h, m)) return null;
  // 분류가 있으면 분류만 봄 ('온천교회' 같은 이름에 속지 않게). 관광공사는 분류를 주지 않아 이름으로
  const text = h.poi.category || h.name.replace(/\(.*?\)/g, "").trim();
  const kind = KINDS.find((x) => x.re.test(text)); // 가장 먼저 맞는 종류 하나로 봄
  if (!kind || (kind.name && !kind.name.test(h.name)) || !suits(kind, on, m)) return null;
  return { word: text.match(kind.re)![0].replace(/^[ ,>]|^.(?=산$)/, ""), want: on.find((f): f is Want => !isCond(f) && kind.is.includes(f)), kind };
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
type Spot = { lat: number; lng: number };
/** 이 동네에서 찾기. 시·군·구는 이름으로 찾아야 유명한 곳이 나옴. 읍·면·동과, 이름 하나로 묶이지 않는 제주 동·서쪽은 가운데에서 둘러봄 */
function finder(code: string, at: Spot, radius: number) {
  const land = askName(code), named = getRegion(code)!.level < 3, own = partsOf(code);
  const ask = (q: string) => (named && !(/^KR-50[EW]$/.test(code) && q !== TOP) ? searchKakao(`${land} ${q}`) : searchKakao(q, at, radius, true)).catch(() => []);
  const here = async (h: PoiHit) => !named || pathOf((await locate(h.lng, h.lat, "KR").catch(() => null)) ?? "").some((c) => c === code || own.includes(c));
  return { land, named, ask, here };
}

const seasons = new Map<string, Promise<Rec[]>>(); // 추천받기와 동네 추천이 같은 것을 또 찾지 않게
/** 이 달에 찾기 좋은 곳들. 동네마다 다른 것이 먼저 나오게 돌려 놓음 */
export function seasonSpots(code: string, at: Spot, radius: number, m: number): Promise<Rec[]> {
  const k = `${code} ${m}`;
  if (!seasons.has(k)) seasons.set(k, findSeason(code, at, radius, m).then((xs) => { if (!xs.length) seasons.delete(k); return xs; }));
  return seasons.get(k)!;
}
async function findSeason(code: string, at: Spot, radius: number, m: number): Promise<Rec[]> {
  const { land, ask, here } = finder(code, at, radius), now = SEASON.filter((s) => s.m.includes(m)), n = Number(partsOf(code)[0].replace(/\D/g, "")) % now.length;
  const mine = [...now.slice(n), ...now.slice(0, n)];
  const found = await Promise.all(mine.map((s) => ask(s.ask))), out: Rec[] = [];
  for (let i = 0; i < 8; i++) for (const [j, xs] of found.entries()) {
    const h = xs[i], s = mine[j];
    if (!h || bad(h, m) || !s.ok.test(h.poi.category) || (s.ask === "계곡" && !h.name.includes("계곡")) || out.some((y) => samePlace(y.hit, h) || sameSite(y.hit, h, land)) || !(await here(h))) continue;
    out.push({ hit: h, why: s.say, season: s.say });
  }
  return out.slice(0, 6);
}

/** 이 동네에서 많이 찾는 곳 (철이 아닌 곳과 무엇인지 모르는 곳은 뺌). 계절 코스의 마지막에 들를 곳 */
export async function famous(code: string, at: Spot, radius: number, m: number): Promise<Rec[]> {
  const { ask, here } = finder(code, at, radius), out: Rec[] = [];
  for (const hit of await ask(TOP)) if (!bad(hit, m) && KINDS.some((k) => k.re.test(hit.poi.category)) && (await here(hit))) out.push({ hit });
  return inSeason([], out, m);
}

/** 이 동네에서 조건이 분명한 곳들. 철에 맞는 곳, 많이 찾는 곳, 관광공사 순서로 모아 고른 조건에 꼭 맞는 종류일수록 앞으로 */
export async function fitSpots(on: Fit[], code: string, at: Spot, radius: number, spots: Rec[], m = 0): Promise<Rec[]> {
  const kinds = KINDS.filter((k) => suits(k, on, m)), conds = on.filter(isCond).map((f) => FITS[f]).join(" · ");
  const { land, named, ask, here } = finder(code, at, radius);
  const [season, top, ...found] = await Promise.all([m ? seasonSpots(code, at, radius, m) : [], named ? ask(TOP).then((xs) => xs.map((hit): Rec => ({ hit }))) : [], ...kinds.map((k) => ask(k.ask).then((xs) => xs.map((hit): Rec => ({ hit }))))]);

  const out: { rec: Rec; kind: Kind }[] = [], all: Rec[] = [...season, ...top, ...spots];
  for (let i = 0; i < 15; i++) for (const xs of found) if (xs[i]) all.push(xs[i]); // 종류가 골고루 섞이게
  const n = new Map<Kind, number>(); // 종류마다 다섯 곳까지
  for (const x of all) {
    const w = fits(on, x.hit, m);
    if (!w || !(await here(x.hit))) continue;
    const i = out.findIndex((y) => samePlace(y.rec.hit, x.hit) || sameSite(y.rec.hit, x.hit, land));
    const rec: Rec = { ...x, want: w.want, why: x.season ?? [conds, w.word].filter(Boolean).join(" · ") };
    if (i >= 0) { // 부속 건물이 먼저 나왔으면 본래 이름으로, 사진은 있는 쪽 것을
      const y = out[i].rec;
      if (bareName(x.hit.name).length < bareName(y.hit.name).length && !y.img) out[i] = { rec: { ...rec, season: y.season, why: y.season ?? rec.why }, kind: w.kind };
      else if (x.img && !y.img) out[i].rec = { ...y, img: x.img };
      continue;
    }
    if ((n.get(w.kind) ?? 0) >= 5) continue;
    n.set(w.kind, (n.get(w.kind) ?? 0) + 1);
    out.push({ rec, kind: w.kind });
  }
  const sea = out.some((x) => x.kind.ask === "해수욕장"); // 해변이 없는 동네의 포구는 강나루
  const good = out.filter((x) => sea || x.kind.re !== PORT).sort((a, b) => score(b.kind, on) - score(a.kind, on)).map((x) => x.rec);
  const wants = on.filter((f) => !isCond(f));
  if (wants.length < 2) return good.slice(0, 15);
  const by = wants.map((w) => good.filter((x) => x.want === w));
  return good.flatMap((_, i) => by.flatMap((xs) => xs[i] ?? [])).slice(0, 15);
}
