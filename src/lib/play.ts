// 놀이 규칙: 땅 잇기와 퀘스트. 전부 여행 기록에서 계산하므로 따로 저장하지 않고, 가족이 같은 것을 봄
import { useEffect, useState } from "react";
import { OLD_TAG, type TripFull } from "../data/repo";
import { getRegion, isPref, shortSido } from "../geo/regions";
import { countOf, landOf, LANDS, type Land } from "../geo/lands";
import { adjOf, loadAdj } from "./cart";
import { distM } from "./here";
import { allSgg, firstVisits, sggKey } from "./stats";

const SGG = /^KR-\d{5}$/;
const sggOf = (p: TripFull["places"][number]) => p.regionPath.filter((x) => SGG.test(x)).map(sggKey);
const codes = (s: string) => new Set(s.split(" ").map((c) => sggKey(`KR-${c}`)));
/** 바다에 닿은 시군구 */
const COAST = "12110 12130 12150 12190 12740 12750 12770 12780 12790 12810 12820 12830 12850 12860 12870 26110 26140 26170 26290 26350 26500 26380 26440 26200 26710 28125 28155 28185 28200 28275 28710 28720 31140 31170 31200 31710 41220 41591 41273 41390 41570 44200 44270 44210 44825 44800 44180 44770 47111 47113 47130 47770 47930 47940 48125 48129 48220 48240 48310 48820 48840 48850 50110 50130 51150 51170 51210 51230 51820 51830 52130 52210 52790 52800";
/** 섬 (다리로 이어진 큰 섬 포함) */
const ISLE = "12850 12860 12870 28155 28710 28720 47940 48310 48840 50110 50130";

/** 이웃 땅 표를 받았는지 */
export function useAdj(): boolean {
  const [on, set] = useState(false);
  useEffect(() => { void loadAdj().then(() => set(true)); }, []);
  return on;
}

/** 이웃한 시군구 (일반구는 시 하나로 합침) */
function links(): Map<string, Set<string>> {
  const m = new Map<string, Set<string>>();
  for (const [code, near] of adjOf()) {
    if (!SGG.test(code)) continue;
    const k = sggKey(code), set = m.get(k) ?? new Set<string>();
    for (const n of near) if (SGG.test(n) && sggKey(n) !== k) set.add(sggKey(n));
    m.set(k, set);
  }
  return m;
}

export type Chain = { lands: string[]; next: { key: string; size: number } | null };
/** 가장 크게 이어진 우리 땅과, 한 곳만 더 가면 가장 크게 이어지는 땅. from을 주면 그곳이 든 땅덩어리 */
export function chainOf(got: Set<string>, from?: string): Chain {
  const near = links(), group = new Map<string, string[]>();
  let best: string[] = [];
  for (const k of got) {
    if (group.has(k)) continue;
    const g = [k];
    group.set(k, g);
    for (const a of g) for (const b of near.get(a) ?? []) if (got.has(b) && !group.has(b)) { group.set(b, g); g.push(b); }
    if (g.length > best.length) best = g;
  }
  let next: Chain["next"] = null, joins = 0;
  for (const [k, ns] of near) {
    if (got.has(k)) continue;
    const gs = new Set([...ns].map((n) => group.get(n)).filter((g) => !!g));
    const size = [...gs].reduce((n, g) => n + g!.length, 1);
    // 떨어진 두 땅을 잇는 곳이 먼저, 그다음 더 커지는 곳
    if (gs.size && (Math.min(gs.size, 2) > joins || (Math.min(gs.size, 2) === joins && size > next!.size))) { next = { key: k, size }; joins = Math.min(gs.size, 2); }
  }
  return { lands: (from && group.get(from)) || best, next };
}

/** 시군구 키 → 지도에서 열 수 있는 코드 (여러 구로 된 시는 시·도) */
export const keyRegion = (key: string) => (key.includes(":") ? key.split(":")[0] : key);

export type Quest = { id: string; title: string; got: number; need: number; unit: string; region?: string };
/** 모든 퀘스트. 단계가 있는 것은 이룬 단계 전부와 다음 단계 하나 */
export function quests(trips: TripFull[]): { open: Quest[]; done: Quest[]; best: Quest[] } {
  const real = trips.filter((t) => t.status === "confirmed");
  const fv = firstVisits(real), keys = new Set(fv.keys());
  const list: Quest[] = [];
  const steps = (id: string, got: number, needs: number[], title: (n: number) => string, unit = "곳") => {
    for (const need of needs) {
      list.push({ id: `${id}-${need}`, title: title(need), got: Math.min(got, need), need, unit });
      if (got < need) break;
    }
  };
  const count = (s: string) => [...codes(s)].filter((k) => keys.has(k)).length;
  const perTrip = real.map((t) => new Set(t.places.flatMap(sggOf)));
  const again = new Map<string, number>();
  for (const s of perTrip) for (const k of s) again.set(k, (again.get(k) ?? 0) + 1);

  steps("sea", count(COAST), [1, 3, 5, 10, 20, 40], (n) => `바다 있는 땅 ${n}곳`);
  steps("chain", chainOf(keys).lands.length, [2, 3, 5, 10, 20, 40, 80], (n) => `땅 ${n}곳 한 덩어리로 잇기`);
  steps("isle", count(ISLE), [1, 3, 5], (n) => `섬 땅 ${n}곳`);
  steps("land", keys.size, [1, 5, 10, 30, 50, 100, 150, 200], (n) => `우리 땅 ${n}곳`);
  steps("sido", [...allSgg().values()].filter((s) => [...s].some((k) => keys.has(k))).length, [3, 5, 8, 12, 16], (n) => `시·도 ${n}곳 밟아 보기`);
  steps("trip", Math.max(0, ...perTrip.filter((_, i) => !real[i].tags.includes(OLD_TAG)).map((s) => s.size)), [2, 3, 5], (n) => `한 번 여행에 땅 ${n}곳`);
  steps("again", Math.max(0, ...again.values()), [3, 5, 10], (n) => `단골 땅 만들기 (같은 곳 ${n}번)`, "번");
  steps("season", new Set(real.filter((t) => t.startDate).map((t) => Math.floor((Number(t.startDate!.slice(5, 7)) % 12) / 3))).size, [4], () => "봄·여름·가을·겨울 여행 모으기", "계절");
  more(real, steps);
  japan(real, steps);
  for (const l of Object.values(LANDS)) if (l.code !== "JP") abroad(l, real, steps);
  steps("mon", [...new Set(real.map((t) => t.startDate?.slice(0, 7)).filter((m) => !!m))].filter((m) => { const q = monthQuest(real, m!, fv); return q.got >= q.need; }).length, [1, 3, 6, 12], (n) => `이달의 퀘스트 ${n}번`, "번");
  steps("week", Array.from({ length: Math.max(0, weekNo() + 1) }, (_, i) => weekQuest(trips, i)).filter((q) => q.got >= q.need).length, [1, 5, 15, 30], (n) => `주간 퀘스트 ${n}번 깨기`, "번");
  // 해마다 새로 시작하는 퀘스트
  const now = new Date().getFullYear(), years = new Set([now, ...[...fv.values()].filter((d) => !!d).map((d) => Number(d!.slice(0, 4)))]);
  for (const y of years) steps(`y${y}`, [...fv.values()].filter((d) => d?.startsWith(String(y))).length, [1, 3, 5, 10, 20], (n) => `${y}년 새 땅 ${n}곳`);
  for (const [code, set] of allSgg()) {
    const got = [...set].filter((k) => keys.has(k)).length;
    if (got && set.size > 1) list.push({ id: `all-${code}`, title: `${shortSido(getRegion(code)?.name ?? "")} 완전 정복`, got, need: set.size, unit: "곳", region: code });
  }
  const done = list.filter((q) => q.got >= q.need);
  // 조금만 더 하면 되는 것부터. 지난해 퀘스트는 이룰 수 없으니 뺌
  const left = (q: Quest) => q.need - q.got + (q.got ? 0 : 2); // 이미 시작한 것이 먼저
  const open = list.filter((q) => q.got < q.need && !/^(mon|week)-/.test(q.id) && (!/^y\d/.test(q.id) || q.id.startsWith(`y${now}`)))
    .sort((a, b) => left(a) - left(b) || b.got / b.need - a.got / a.need);
  // 도장의 귀한 정도: 완전 정복, 그다음 높은 단계, 같은 단계면 해외가 먼저
  const rank = (q: Quest) => (q.region ? 100 : done.filter((d) => stampKey(d) === stampKey(q)).length) + (/^w(?!inter)/.test(q.id) ? 0.5 : 0);
  // 단계가 있는 것은 가장 높이 오른 도장 하나만 (id = 종류-단계)
  const best = [...new Map(done.map((q) => [stampKey(q), q])).values()]
    .sort((a, b) => rank(b) - rank(a)); // 어렵게 딴 도장이 앞에
  return { open, done, best };
}

/** 퀘스트 종류: 도장 그림과 고양이 동작을 고를 때 */
export const kindOf = (q: Quest) => q.id.split("-")[0].replace(/^y\d+$/, "year").replace(/^mon(?=[a-z])(?!th$)/, "").replace(/^wz\d$/, "wz").replace(/^w[A-Z]{2}(\D+)\d*$/, (_, k) => (k === "z" ? "wz" : `wj${k}`));
/** 그 나라에서만 깨는 퀘스트면 나라 코드. 일본은 먼저 생겨서 도장 이름(wj…, wz…)이 다름 */
export const questLand = (q: Quest): string | undefined => (/^w[jz]/.test(q.id) ? "JP" : /^w([A-Z]{2})/.exec(q.id)?.[1]);
const stampKey = (q: Quest) => (q.id.startsWith("all-") ? q.id : q.id.split("-")[0]);

// 장소를 검색해서 고른 기록의 분류 이름으로 셈 (카카오는 끝의 두 단계만 남아 있어서 음식 이름을 직접 봄)
const CAFE = /카페|커피|제과|베이커리|디저트|찻집|cafe|coffee|bakery/i;
const FOOD = /음식|식당|한식|중식|중국요리|일식|양식|분식|뷔페|고기|갈비|삼겹살|곱창|막창|족발|보쌈|국밥|곰탕|감자탕|설렁탕|해장국|삼계탕|추어|찌개|전골|국수|칼국수|냉면|수제비|쌈밥|한정식|순대|두부|죽$|생선|해물|해산물|조개|장어|아구|복어|게,대게|참치|초밥|돈까스|라면|우동|샤브샤브|닭|치킨|오리|피자|햄버거|패스트푸드|떡볶이|스테이크|이탈리안|레스토랑|술집|호프|포장마차|restaurant|food/i;
const SPOT: [string, RegExp, number[], (n: number) => string][] = [
  ["food", FOOD, [3, 10, 30, 50], (n) => `맛집 ${n}곳`],
  ["cafe", CAFE, [3, 10, 30], (n) => `카페 ${n}곳`],
  ["market", /시장(?!조사)/, [1, 3, 5, 10], (n) => `시장 구경 ${n}곳`],
  ["spa", /온천|찜질방|사우나|목욕탕|스파|hot_spring|\bspa\b/i, [1, 3, 5], (n) => `온천·찜질방 ${n}곳`],
  ["mount", /산$|산봉우리|오름|등산|둘레길|봉$|\bpeak\b/i, [1, 3, 10], (n) => `산과 오름 ${n}곳`],
  ["museum", /박물관|미술관|기념관|전시관|과학관|museum|gallery/i, [1, 3, 5, 10], (n) => `박물관·미술관 ${n}곳`],
];
/** 검색해서 고른 장소의 종류. 카페는 맛집에서 빼고, 이름이 '○○시장 국밥'인 식당은 시장이 아님 */
function spotKind(p: TripFull["places"][number]) {
  if (!p.poi || p.poi.source === "city") return undefined;
  const c = p.poi.category, is = (k: string) => SPOT.find((x) => x[0] === k)![1].test(c) || (!/^(food|cafe)$/.test(k) && c === "" && SPOT.find((x) => x[0] === k)![1].test(p.name));
  return ["cafe", "food", "market", "spa", "museum", "mount"].find(is);
}

// 달마다 가족이 함께 깨는 퀘스트 하나 (1월부터). 순위는 매기지 않음
const MONTH: [kind: string, need: number, title: string, unit?: string][] = [
  ["land", 1, "처음 가는 땅 1곳 칠하기"], ["spa", 1, "온천이나 찜질방에서 몸 녹이기"], ["market", 1, "시장 1곳 구경하기"], ["land", 1, "봄맞이 새 땅 1곳 칠하기"],
  ["food", 3, "맛집 3곳 함께 가기"], ["mount", 1, "산이나 오름 1곳 오르기"], ["sea", 1, "바다 있는 땅 1곳 가기"], ["sea", 2, "바다 있는 땅 2곳 가기"],
  ["museum", 1, "박물관이나 미술관 1곳 가기"], ["mount", 1, "단풍 보러 산 1곳 오르기"], ["cafe", 3, "카페 3곳 함께 가기"], ["photo", 10, "여행 사진 10장 남기기", "장"],
];
export type MonthQuest = Quest & { month: number; who: string[] };
/** 그 달(2026-12)에 떠난 여행으로 셈. who = 보탠 기록을 쓴 사람 */
export function monthQuest(trips: TripFull[], ym: string, fv = firstVisits(trips)): MonthQuest {
  const month = Number(ym.slice(5, 7)), [kind, need, title, unit = "곳"] = MONTH[month - 1];
  const got = new Set<string>(), who = new Set<string>();
  for (const t of trips) {
    if (t.status !== "confirmed" || !t.startDate?.startsWith(ym)) continue;
    const mine = kind === "photo" ? t.media.filter((m) => m.kind === "photo").map((m) => m.id)
      : kind === "land" ? t.places.flatMap(sggOf).filter((k) => fv.get(k)?.startsWith(ym))
      : kind === "sea" ? t.places.flatMap(sggOf).filter((k) => coast().has(k))
      : t.places.filter((p) => spotKind(p) === kind).map((p) => p.name.replace(/\s/g, ""));
    mine.forEach((x) => got.add(x));
    if (mine.length && t.author) who.add(t.author);
  }
  return { id: `mon${kind}-${need}`, title, got: Math.min(got.size, need), need, unit, month, who: [...who] };
}
// 주마다 하나, 집에서 1~2분이면 되는 퀘스트. 월요일에 바뀌고, 못 깨도 잃는 것은 없음
const WEEK0 = new Date(2026, 11, 28); // 처음 시작한 월요일
const WEEK: [kind: string, need: number, title: string, unit: string][] = [
  ["talk", 1, "기록에 한마디 남기기", "번"], ["old", 1, "한 달 넘은 여행 하나 적어 두기", "번"], ["plan", 1, "다음에 갈 여행 계획 하나 만들기", "번"], ["paw", 3, "기록 3개에 발도장 찍기", "개"],
];
const monday = (i: number) => new Date(WEEK0.getFullYear(), WEEK0.getMonth(), WEEK0.getDate() + i * 7).getTime();
/** 처음 시작한 주부터 몇째 주인지 */
export const weekNo = (at = Date.now()) => { let i = Math.floor((at - monday(0)) / 6048e5) + 1; while (monday(i) > at) i--; return i; };
export type WeekQuest = Quest & { kind: string; who: string[] };
export function weekQuest(trips: TripFull[], i = weekNo()): WeekQuest {
  // 기록이 하나도 없으면 할 수 있는 것부터
  if (!trips.length) return { id: "weekfirst-1", kind: "first", title: "첫 여행 기록하기", got: 0, need: 1, unit: "번", who: [] };
  const [kind, need, title, unit] = WEEK[((i % 4) + 4) % 4], from = monday(i), to = monday(i + 1);
  const hit = (x: { createdAt: number }) => x.createdAt >= from && x.createdAt < to;
  const marks = (k: string) => trips.flatMap((t) => t.marks.filter((m) => m.kind === k && hit(m)));
  // 여행한 날과 적은 날의 사이 (날짜가 없으면 셀 수 없음)
  const ago = (t: TripFull) => (t.startDate ? (t.createdAt - Date.parse(`${t.startDate}T00:00`)) / 864e5 : NaN);
  const mine: { target: string; author: string }[] = kind === "talk" ? marks("say") : kind === "paw" ? marks("paw")
    : trips.filter((t) => hit(t) && (kind === "old" ? t.status === "confirmed" && ago(t) > 30 : t.status === "draft" || ago(t) < 0)).map((t) => ({ target: t.id, author: t.author }));
  return { id: `week${kind}-${need}`, kind, title, got: Math.min(new Set(mine.map((m) => m.target)).size, need), need, unit, who: [...new Set(mine.map((m) => m.author).filter(Boolean))] };
}
/** 이번 주가 며칠 남았는지 */
export const weekLeft = () => { const n = 6 - ((new Date().getDay() + 6) % 7); return n ? `${n}일 남음` : "오늘까지"; };
/** 이달이 며칠 남았는지 */
export function daysLeft() {
  const d = new Date(), n = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() - d.getDate();
  return n ? `${n}일 남음` : "오늘까지";
}
let shore: Set<string> | null = null;
const coast = () => (shore ??= codes(COAST));

type Steps = (id: string, got: number, needs: number[], title: (n: number) => string, unit?: string) => void;
const dayGap = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

/** 해외, 먹고 놀기, 언제, 추억 */
function more(real: TripFull[], steps: Steps) {
  const abroad = real.map((t) => t.places.filter((p) => p.regionPath[0] !== "KR")).filter((ps) => ps.length);
  const areas = abroad.map((ps) => new Set(ps.map((p) => p.regionPath[1] ?? p.regionPath[0])));
  const lands = abroad.map((ps) => new Set(ps.map((p) => p.regionPath[0])));
  const per = new Map<string, number>();
  for (const s of lands) for (const c of s) per.set(c, (per.get(c) ?? 0) + 1);
  const seoul = { lat: 37.55, lng: 126.99 };
  const far = new Set(abroad.flat().filter((p) => {
    const c = getRegion(p.regionCode)?.center;
    return c && distM(seoul, { lat: p.lat ?? c[1], lng: p.lng ?? c[0] }) > 5e6;
  }).map((p) => p.regionPath[0]));
  steps("wland", per.size, [1, 3, 5, 10, 20], (n) => `다녀온 나라 ${n}곳`);
  steps("wcity", new Set(areas.flatMap((s) => [...s])).size, [2, 5, 10, 20], (n) => `해외 지역 ${n}곳`);
  steps("wtrip", abroad.length, [1, 3, 5, 10], (n) => `해외여행 ${n}번`, "번");
  steps("wmany", Math.max(0, ...areas.map((s) => s.size)), [2, 3, 5], (n) => `한 번 해외여행에 ${n}곳`);
  steps("wagain", Math.max(0, ...per.values()), [2, 3, 5], (n) => `같은 나라 ${n}번 가기`, "번");
  steps("wfar", far.size, [1, 3, 5], (n) => `지구 저편 먼 나라 ${n}곳`);

  const spots = new Map(real.flatMap((t) => t.places).filter((p) => p.poi && p.poi.source !== "city").map((p) => [p.name.replace(/\s/g, ""), p]));
  const num = Object.fromEntries(SPOT.map(([k]) => [k, 0]));
  for (const p of spots.values()) { const kind = spotKind(p); if (kind) num[kind]++; }
  for (const [k, , needs, title] of SPOT) steps(k, num[k], needs, title);

  const dated = real.filter((t) => t.startDate);
  const nights = (t: TripFull) => (t.endDate ? dayGap(t.startDate!, t.endDate) : 0);
  const month = (t: TripFull) => Number(t.startDate!.slice(5, 7));
  steps("day", dated.filter((t) => nights(t) === 0).length, [3, 10, 30], (n) => `당일치기 ${n}번`, "번");
  steps("stay", dated.filter((t) => nights(t) >= 2).length, [1, 5, 10], (n) => `2박 넘게 놀기 ${n}번`, "번");
  steps("winter", dated.filter((t) => [12, 1, 2].includes(month(t))).length, [1, 3, 5, 10], (n) => `한겨울 여행 ${n}번`, "번");
  steps("month", new Set(dated.map(month)).size, [6, 12], (n) => (n === 12 ? "1월부터 12월까지 다 여행하기" : `서로 다른 ${n}달에 여행하기`), "달");
  // 12월 31일이나 1월 1일을 여행지에서
  steps("newyear", dated.filter((t) => { const a = Date.parse(t.startDate!); return Array.from({ length: Math.min(60, Math.max(0, nights(t))) + 1 }, (_, i) => new Date(a + i * 864e5).toISOString().slice(5, 10)).some((d) => d === "12-31" || d === "01-01"); }).length, [1, 3], (n) => `여행지에서 해넘이 ${n}번`, "번");

  steps("photo", real.reduce((n, t) => n + t.media.filter((m) => m.kind === "photo").length, 0), [10, 50, 100, 500], (n) => `사진 ${n}장 모으기`, "장");
  steps("story", real.filter((t) => t.memo.trim().length >= 200).length, [1, 5, 20], (n) => `긴 이야기 ${n}편 쓰기 (200자 넘게)`, "편");
  steps("family", new Set(real.map((t) => t.author).filter(Boolean)).size, [2], () => "둘이 같이 기록하기", "명");
}

/** 그 나라에서 다녀온 현·성 */
export const prefsOf = (trips: TripFull[], land: string) => new Set(trips.filter((t) => t.status === "confirmed").flatMap((t) => t.places.flatMap((p) => p.regionPath.filter((c) => isPref(c) && landOf(c)!.code === land))));
/** 일본. 한 번도 안 간 팀에는 나오지 않음 */
function japan(real: TripFull[], steps: Steps) {
  const ZONES = LANDS.JP.zones, got = prefsOf(real, "JP"), jp = real.flatMap((t) => t.places).filter((p) => p.regionPath[0] === "JP");
  if (!jp.length) return;
  const zone = (z: Land["zones"][number]) => z.prefs.filter((c) => got.has(c)).length, has = (n: string) => zone(ZONES.find((z) => z.name === n)!) > 0;
  steps("wjland", got.size, [3, 5, 10, 20, 47], (n) => `일본 현 ${n}곳 칠하기`);
  steps("wjzone", ZONES.filter(zone).length, [3, 6, 9], (n) => `일본 지방 ${n}곳 밟기`);
  steps("wjisle", [has("홋카이도"), has("시코쿠"), has("규슈"), ["도호쿠", "간토", "주부", "간사이", "주고쿠"].some(has)].filter(Boolean).length, [4], () => "일본 큰 섬 넷 다 밟기");
  const kinds = new Map(jp.map((p) => [p.name.replace(/\s/g, ""), spotKind(p)])), n = (k: string) => [...kinds.values()].filter((x) => x === k).length;
  steps("wjspa", n("spa"), [1, 3], (n) => (n === 1 ? "일본에서 온천 하기" : `일본 온천 ${n}곳`));
  steps("wjfood", n("food"), [3, 10, 30], (n) => `일본 맛집 ${n}곳`);
  ZONES.forEach((z, i) => { const all = z.prefs.length; if (all > 1 && zone(z)) steps(`wz${i}`, zone(z), [3, all], (n) => (n === all ? `${z.name} 완전 정복` : `${z.name} ${n}곳 칠하기`)); });
}

/** 그 밖의 나라: 땅, 지방, 맛집. 한 번도 안 간 팀에는 나오지 않음 */
function abroad(l: Land, real: TripFull[], steps: Steps) {
  const been = real.flatMap((t) => t.places).filter((p) => p.regionPath[0] === l.code);
  if (!been.length) return;
  const got = prefsOf(real, l.code), zone = (z: Land["zones"][number]) => z.prefs.filter((c) => got.has(c)).length;
  steps(`w${l.code}land`, got.size, [3, 5, 10, ...(countOf(l) > 22 ? [20] : []), countOf(l)], (n) => `${l.name} ${l.unit} ${n}곳 칠하기`);
  steps(`w${l.code}zone`, l.zones.filter(zone).length, [3, 6, l.zones.length], (n) => `${l.name} ${l.zone} ${n}곳 밟기`);
  steps(`w${l.code}food`, new Set(been.filter((p) => spotKind(p) === "food").map((p) => p.name.replace(/\s/g, ""))).size, [3, 10, 30], (n) => `${l.name} 맛집 ${n}곳`);
  l.zones.forEach((z, i) => { const all = z.prefs.length; if (all > 1 && zone(z)) steps(`w${l.code}z${i}`, zone(z), [...new Set([Math.min(3, all), all])], (n) => (n === all ? `${z.name} 완전 정복` : `${z.name} ${n}곳 칠하기`)); });
}

export type Title = { id: string; name: string; hint: string; got: number; need: number };
/** 칭호: 앞의 일곱은 도장 개수, 뒤는 분야별 */
export function titles(best: Quest[], done: Quest[]): Title[] {
  const n = best.length, reach = (kind: string) => Math.max(0, ...done.filter((q) => kindOf(q) === kind).map((q) => q.need));
  const world = best.filter((q) => ["wland", "wcity", "wtrip", "wmany", "wagain", "wfar"].includes(kindOf(q))).length;
  const by = (kind: string, need: number) => (reach(kind) >= need ? 1 : 0);
  return [
    ...([[1, "이불 밖은 신난다"], [5, "여행초심가"], [10, "주말이 모자라"], [15, "엉덩이가 가벼운 가족"], [20, "동네방네 소문난 가족"], [30, "걸어 다니는 지도"], [40, "김정호도 놀란 가족"]] as [number, string][])
      .map(([need, name]) => ({ id: `n${need}`, name, hint: `도장 ${need}개 모으기`, got: Math.min(n, need), need })),
    { id: "world", name: "먼나라이웃나라", hint: "해외 도장 5개 모으기", got: Math.min(world, 5), need: 5 },
    { id: "sea", name: "짠내 나는 가족", hint: "바다 있는 땅 10곳", got: by("sea", 10), need: 1 },
    { id: "isle", name: "섬며들다", hint: "섬 땅 3곳", got: by("isle", 3), need: 1 },
    { id: "food", name: "금강산도 식후경", hint: "맛집 10곳", got: by("food", 10), need: 1 },
    { id: "again", name: "명예 주민", hint: "같은 곳 10번 가기", got: by("again", 10), need: 1 },
    { id: "all", name: "땅부자", hint: "시·도 완전 정복 3곳", got: Math.min(3, best.filter((q) => q.id.startsWith("all-")).length), need: 3 },
    { id: "winter", name: "추위를 잊은 냥", hint: "한겨울 여행 5번", got: by("winter", 5), need: 1 },
    { id: "photo", name: "남는 건 사진뿐", hint: "사진 100장", got: by("photo", 100), need: 1 },
    { id: "jp3", name: "초밥 냄새 맡은 냥", hint: "일본 현 3곳", got: by("wjland", 3), need: 1 },
    { id: "jpspa", name: "온천에 녹은 냥", hint: "일본에서 온천 하기", got: by("wjspa", 1), need: 1 },
    { id: "jp6", name: "신칸센 단골", hint: "일본 지방 6곳", got: by("wjzone", 6), need: 1 },
    { id: "vn3", name: "쌀국수 두 그릇 냥", hint: "베트남 성 3곳", got: by("wVNland", 3), need: 1 },
    { id: "vn6", name: "다낭시 명예 시민", hint: "베트남 지역 6곳", got: by("wVNzone", 6), need: 1 },
    { id: "tw3", name: "버블티 두 잔째 냥", hint: "대만 현·시 3곳", got: by("wTWland", 3), need: 1 },
    { id: "tw6", name: "야시장 마감 요정", hint: "대만 지역 6곳", got: by("wTWzone", 6), need: 1 },
    { id: "th3", name: "팟타이 볶는 냥", hint: "태국 주 3곳", got: by("wTHland", 3), need: 1 },
    { id: "th6", name: "툭툭 뒷자리 단골", hint: "태국 지역 6곳", got: by("wTHzone", 6), need: 1 },
  ];
}
/** 달고 있는 칭호: 고른 것, 없으면 도장 개수로 가장 높이 오른 것 */
export function titleNow(list: Title[], picked: string | null): Title | undefined {
  const mine = list.filter((t) => t.got >= t.need);
  return mine.find((t) => t.id === picked) ?? mine.filter((t) => /^n\d/.test(t.id)).at(-1);
}

const POSE: Record<string, string> = {
  sea: "n-jump", chain: "pair", isle: "n-belly", land: "../nyang", sido: "hike", trip: "hike", again: "boxed", season: "party", year: "pair", all: "party",
  wland: "plane", wcity: "hike", wtrip: "plane", wmany: "tumble", wagain: "boxed", wfar: "crash",
  wjland: "n-jump", wjzone: "bags", wjisle: "swim", wjspa: "spa", wjfood: "eat", wz: "run",
  food: "n-pounce", cafe: "c-roll", market: "tumble", spa: "c-sleep", mount: "hike", museum: "c-sit",
  day: "n-walk", stay: "c-sleep", winter: "boxed", month: "c-stretch", newyear: "party", photo: "photo", story: "n-sit", family: "pair", mon: "party",
  weekfirst: "hike", weektalk: "n-sit", weekold: "photo", weekplan: "plane", weekpaw: "n-walk",
};
/** 퀘스트마다 어울리는 고양이 동작. 함께 보이는 것끼리는 겹치지 않게 */
export function posesFor(qs: Quest[]): string[] {
  const used = new Set<string>();
  return qs.map((q) => {
    const want = POSE[kindOf(q)] ?? "../nyang";
    const p = !used.has(want) ? want : ["n-belly", "crash", "boxed", "c-roll", "n-pounce", "party", "c-sit"].find((x) => !used.has(x))!;
    used.add(p);
    return `./art/pose/${p}.webp`;
  });
}
