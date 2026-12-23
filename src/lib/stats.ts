// 정복률·결산·추억 카드용 계산. 시군구는 일반구를 시 하나로 합쳐 센다 (수원 장안구·팔달구 → 수원시)
import type { TripFull } from "../data/repo";
import { childrenOf, getRegion, shortSido } from "../geo/regions";
import { today } from "./store";

const SGG = /^KR-\d{5}$/;
const CITY_GU = /^(.+시).+구$/;

/** 시군구 코드 → 합친 키 (일반구면 "KR-41:수원시", 아니면 코드 그대로) */
export function sggKey(code: string): string {
  const r = getRegion(code);
  const m = r?.name.match(CITY_GU);
  return m ? `${r!.parent}:${m[1]}` : code;
}
export const sggName = (key: string) => (key.includes(":") ? key.split(":")[1] : getRegion(key)?.name ?? key);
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
  const set = allSgg().get(code);
  if (!set || set.size < 2) return null;
  return { got: [...set].filter((k) => fv.has(k)).length, total: set.size };
}

const days = (a: string, b: string | null) => Math.round((new Date((b ?? a) + "T00:00").getTime() - new Date(a + "T00:00").getTime()) / 864e5) + 1;

export type Recap = {
  year: number;
  trips: TripFull[];
  days: number;
  newPlaces: string[]; // 그 해 처음 간 시군구 이름
  top: { name: string; n: number } | null;
  countries: string[];
  months: number[]; // 12칸, 여행 수
  photos: string[]; // media id
};

export function recapOf(all: TripFull[], year: number): Recap {
  const y = String(year);
  const trips = all.filter((t) => t.status === "confirmed" && t.startDate?.startsWith(y)).sort((a, b) => a.startDate!.localeCompare(b.startDate!));
  const fv = firstVisits(all);
  const newPlaces = [...fv].filter(([, d]) => d?.startsWith(y)).sort((a, b) => a[1]!.localeCompare(b[1]!)).map(([k]) => sggName(k));
  const count = new Map<string, number>();
  const countries = new Set<string>();
  const months = Array(12).fill(0);
  for (const t of trips) {
    months[Number(t.startDate!.slice(5, 7)) - 1]++;
    const keys = new Set<string>();
    for (const p of t.places) {
      countries.add(p.regionPath[0]);
      const c = p.regionPath.find((x) => SGG.test(x));
      keys.add(c ? sggName(sggKey(c)) : getRegion(p.regionPath[p.regionPath.length > 1 ? 1 : 0])?.name ?? p.name);
    }
    for (const k of keys) count.set(k, (count.get(k) ?? 0) + 1);
  }
  const best = [...count].sort((a, b) => b[1] - a[1])[0];
  return {
    year,
    trips,
    days: trips.reduce((n, t) => n + days(t.startDate!, t.endDate), 0),
    newPlaces,
    top: best ? { name: best[0], n: best[1] } : null,
    countries: [...countries].map((c) => getRegion(c)?.name ?? c),
    months,
    photos: trips.flatMap((t) => t.media.filter((m) => m.kind === "photo").map((m) => m.id)).slice(0, 6),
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

/** 다음 목표: 시작한 시도 가운데 가장 조금 남은 곳 (같으면 더 많이 채운 곳) */
export function nextGoal(trips: TripFull[]): { code: string; name: string; left: number } | null {
  const fv = firstVisits(trips);
  const open = [...allSgg()].map(([code, set]) => ({ code, total: set.size, got: [...set].filter((k) => fv.has(k)).length }))
    .filter((r) => r.got > 0 && r.got < r.total)
    .sort((a, b) => (a.total - a.got) - (b.total - b.got) || b.got / b.total - a.got / a.total);
  return open[0] ? { code: open[0].code, name: shortSido(getRegion(open[0].code)?.name ?? ""), left: open[0].total - open[0].got } : null;
}
