// 정복률·결산·추억 카드용 계산. 시군구는 일반구를 시 하나로 합쳐 센다 (수원 장안구·팔달구 → 수원시)
import { computeVisits, type TripFull, type Visit } from "../data/repo";
import { guName, childLayerUrl, childrenOf, cityOf, getRegion, isPref, shortSido } from "../geo/regions";
import { today } from "./store";

const SGG = /^KR-\d{5}$/;

/** 시군구 코드 → 합친 키 (일반구면 "KR-41:수원시", 아니면 코드 그대로) */
export const sggKey = cityOf;
/** 여러 도시에 있는 이름(중구, 고성군)은 앞에 시·도를 붙임 */
export function sggName(key: string): string {
  if (key.includes(":")) return key.split(":")[1];
  const n = getRegion(key)?.name ?? key;
  return /구$|^고성군$/.test(n) ? `${shortSido(getRegion(sidoOfKey(key))?.name ?? "")} ${n}`.trim() : n;
}
export const sidoOfKey = (key: string) => key.slice(0, 5);

/** 시도별 전체 시군구 키 */
let all: Map<string, Set<string>> | null = null;
export function allSgg(): Map<string, Set<string>> {
  if (all) return all;
  all = new Map();
  for (const s of childrenOf("KR")) all.set(s.code, new Set(childrenOf(s.code).filter((c) => SGG.test(c.code)).map((c) => sggKey(c.code))));
  return all;
}
export const totalSgg = () => [...allSgg().values()].reduce((n, s) => n + s.size, 0);

const tripDate = (t: TripFull, d: string | null) => d ?? t.startDate;

/** 다녀온 시군구 키 → 처음 간 날짜 */
export function firstVisits(trips: TripFull[]): Map<string, string | null> {
  const m = new Map<string, string | null>();
  for (const t of trips) {
    if (t.status !== "confirmed") continue;
    for (const p of t.places) {
      const c = p.regionPath.find((x) => SGG.test(x));
      if (!c) continue;
      const k = sggKey(c), d = tripDate(t, p.visitedOn);
      const prev = m.get(k);
      if (prev === undefined || (d && (!prev || d < prev))) m.set(k, d ?? null);
    }
  }
  return m;
}

/** 시도(또는 KR 전체)의 정복 현황 */
export function conquest(trips: TripFull[], code: string): { got: number; total: number } | null {
  const fv = firstVisits(trips);
  if (code === "KR") return { got: fv.size, total: totalSgg() };
  if (isPref(code) && childLayerUrl(code)) { const v = computeVisits(trips), all = new Set(childrenOf(code).map((c) => cityOf(c.code))); return { got: [...all].filter((c) => v.has(c)).length, total: all.size }; }
  const set = allSgg().get(code);
  if (!set || set.size < 2) return null;
  return { got: [...set].filter((k) => fv.has(k)).length, total: set.size };
}

/** 다녀온 해외 나라, 최근에 간 순서 */
export const abroadOf = (visits: Map<string, Visit>) =>
  [...visits].filter(([c]) => c !== "KR" && getRegion(c)?.level === 0).sort((a, b) => (b[1].last ?? "").localeCompare(a[1].last ?? "")).map(([code, v]) => ({ code, n: v.visits }));

/** 다녀온 곳 하나와 그곳 기록. subs는 나라 안에서 간 지역 */
export type Been = { name: string; subs: string[]; trips: TripFull[] };
export type Recap = {
  year: number;
  trips: TripFull[]; // 기록
  outings: number; // 날짜가 이어진 기록을 묶은 여행 수
  away: number; // 그중 해외
  days: number; // 겹치는 날은 한 번만
  newPlaces: string[]; // 그 해 처음 간 곳 (국내는 시군구, 해외는 주·현)
  top: { name: string; n: number } | null; // 여행 두 번 이상 간 곳
  home: Been[]; // 국내에서 다녀온 시군구
  countries: Been[]; // 해외 나라
  months: number[]; // 12칸, 여행한 날 수
  photos: string[]; // media id, 여행마다 골고루
};

const isAbroad = (t: TripFull) => t.places.some((p) => p.regionPath[0] !== "KR");
const endOf = (t: TripFull) => (t.endDate && t.endDate > t.startDate! ? t.endDate : t.startDate!);
const nextDay = (d: string) => new Date(Date.parse(d + "T00:00Z") + 864e5).toISOString().slice(0, 10);
/** 결산에서 세는 곳: 국내는 시군구, 해외는 주·현 (모르면 나라) */
const spotOf = (path: string[]) => { const c = path.find((x) => SGG.test(x)); return c ? sggKey(c) : path[1] ?? path[0]; };
const spotName = (k: string) => (k.startsWith("KR-") ? sggName(k) : guName(k));

/** 하루도 안 비고 이어진 기록을 한 여행으로. 국내와 해외는 따로 */
function outingsOf(trips: TripFull[]): TripFull[][] {
  const out: TripFull[][] = [], open = new Map<boolean, { g: TripFull[]; end: string }>();
  for (const t of trips) {
    const k = isAbroad(t), o = open.get(k), end = endOf(t);
    if (o && t.startDate! <= nextDay(o.end)) { o.g.push(t); if (end > o.end) o.end = end; continue; }
    const g = [t];
    out.push(g); open.set(k, { g, end });
  }
  return out;
}

function beenTo(trips: TripFull[], keyOf: (path: string[]) => string | null): Been[] {
  const m = new Map<string, { subs: Set<string>; trips: Set<TripFull> }>();
  for (const t of trips) for (const p of t.places) {
    const k = keyOf(p.regionPath), b = k && (m.get(k) ?? m.set(k, { subs: new Set(), trips: new Set() }).get(k)!);
    if (!b) continue;
    b.trips.add(t);
    if (spotOf(p.regionPath) !== k) b.subs.add(spotName(spotOf(p.regionPath)));
  }
  return [...m].map(([k, b]) => ({ name: spotName(k), subs: [...b.subs], trips: [...b.trips] }));
}

export type Stamp = { key: string; no: number; code: string; name: string; subs: string[]; trips: TripFull[]; from: string | null; to: string | null };
/** 여권 도장: 해외여행마다 간 나라에 하나씩, 새로 간 곳부터. 날짜를 모르는 기록은 나라마다 하나로 모아 맨 뒤에 */
export function passOf(all: TripFull[]): Stamp[] {
  const out = all.filter((t) => t.status === "confirmed" && isAbroad(t));
  const dated = out.filter((t) => t.startDate).sort((a, b) => a.startDate!.localeCompare(b.startDate!)), rest = out.filter((t) => !t.startDate);
  const list = [rest, ...outingsOf(dated)].flatMap((g) => {
    const codes = new Set(g.flatMap((t) => t.places.map((p) => p.regionPath[0])).filter((c) => c !== "KR"));
    return [...codes].map((code) => {
      const [b] = beenTo(g, (path) => (path[0] === code ? code : null)), from = b.trips[0].startDate || null;
      return { ...b, code, from, to: from && b.trips.map(endOf).sort().at(-1)!, key: `${code}-${from ?? "x"}` };
    });
  });
  const dates = list.map((s, no) => ({ ...s, no })); // 오래된 도장부터 번호: 새 도장이 생겨도 옛 도장 모양은 그대로
  return [...dates.filter((s) => s.from).reverse(), ...dates.filter((s) => !s.from)];
}

/** 줄마다 하나씩 번갈아 꺼냄 */
const deal = <T,>(rows: T[][]) => Array.from({ length: Math.max(0, ...rows.map((r) => r.length)) }, (_, i) => rows.flatMap((r) => r.slice(i, i + 1))).flat();
/** 고르게 n개 (앞 달에만 몰리지 않게) */
const spread = <T,>(xs: T[], n: number) => (xs.length <= n ? xs : Array.from({ length: n }, (_, i) => xs[Math.round((i * (xs.length - 1)) / (n - 1))]));

export function recapOf(all: TripFull[], year: number): Recap {
  const y = String(year), done = all.filter((t) => t.status === "confirmed");
  const trips = done.filter((t) => t.startDate?.startsWith(y)).sort((a, b) => a.startDate!.localeCompare(b.startDate!));
  const groups = outingsOf(trips);

  const first = new Map<string, string | null>();
  for (const t of done) for (const p of t.places) {
    const k = spotOf(p.regionPath), d = tripDate(t, p.visitedOn), was = first.get(k);
    if (k && k !== "KR" && !(k.startsWith("KR") && !p.regionPath.some((x) => SGG.test(x))) && (was === undefined || (d && (!was || d < was)))) first.set(k, d ?? null);
  }
  const count = new Map<string, number>();
  for (const g of groups) for (const k of new Set(g.flatMap((t) => t.places.map((p) => spotOf(p.regionPath))))) count.set(k, (count.get(k) ?? 0) + 1);
  const best = [...count].filter(([k, n]) => n > 1 && k !== "KR").sort((a, b) => b[1] - a[1])[0];

  const dates = new Set<string>(); // 지난해부터 이어진 여행도 그 해에 든 날만큼
  for (const t of done) if (t.startDate && t.startDate <= `${y}-12-31`) for (let d = t.startDate < `${y}-01-01` ? `${y}-01-01` : t.startDate; d <= endOf(t) && d.startsWith(y); d = nextDay(d)) dates.add(d);
  const months: number[] = Array(12).fill(0);
  for (const d of dates) months[Number(d.slice(5, 7)) - 1]++;

  const shots = groups.map((g) => deal(g.map((t) => t.media.filter((m) => m.kind === "photo").map((m) => m.id)))).filter((x) => x.length);
  const picked = new Set(deal(spread(shots, 6)).slice(0, 6));
  return {
    year, trips, outings: groups.length, away: groups.filter((g) => isAbroad(g[0])).length, days: dates.size,
    newPlaces: [...first].filter(([, d]) => d?.startsWith(y)).sort((a, b) => a[1]!.localeCompare(b[1]!)).map(([k]) => spotName(k)),
    top: best ? { name: spotName(best[0]), n: best[1] } : null,
    home: beenTo(trips, (path) => { const k = spotOf(path); return /^KR-\d{5}$|^KR-.*:/.test(k) ? k : null; }),
    countries: beenTo(trips, (path) => (path[0] === "KR" ? null : path[0])),
    months,
    photos: shots.flat().filter((id) => picked.has(id)), // 다녀온 순서대로
  };
}

/** 오늘과 겹치는 지난해 여행 (딱 그날 → 앞뒤 3일) */
export function memoryOf(all: TripFull[]): { trip: TripFull; years: number; exact: boolean } | null {
  const now = new Date(today() + "T00:00");
  let best: { trip: TripFull; years: number; exact: boolean; gap: number } | null = null;
  for (const t of all) {
    if (t.status !== "confirmed" || !t.startDate) continue;
    const years = now.getFullYear() - Number(t.startDate.slice(0, 4));
    if (years < 1) continue;
    const shift = (s: string) => new Date(Number(s.slice(0, 4)) + years, Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10))).getTime();
    const a = shift(t.startDate), b = shift(t.endDate ?? t.startDate), x = now.getTime();
    const gap = x < a ? (a - x) / 864e5 : x > b ? (x - b) / 864e5 : 0;
    if (gap > 3) continue;
    if (!best || gap < best.gap || (gap === best.gap && years < best.years)) best = { trip: t, years, exact: gap === 0, gap };
  }
  return best && { trip: best.trip, years: best.years, exact: best.exact };
}

/** 날짜가 지난 계획 (오늘 이전에 끝난 것) */
export const duePlans = (all: TripFull[]) =>
  all.filter((t) => t.status === "draft" && t.startDate && (t.endDate ?? t.startDate) < today());

/** 전국 시군구 중 다녀온 비율 "12.4" */
export const landPct = (got: number) => ((got / (totalSgg() || 1)) * 100).toFixed(1);
