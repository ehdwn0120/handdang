// 코스 추천: 담은 곳과 이어서 많이 가는 곳(티맵 이동 기록), 담은 곳 근처, 처음 가는 지역의 추천 코스
import { getRegion, isWhole, partsOf, pathOf } from "../geo/regions";
import type { Rec } from "../features/Recommend";
import { findPick, type Kind, type Pick } from "./cart";
import { distM } from "./here";
import { withJosa } from "./josa";
import { bareName, nick, samePlace, searchKakao, searchKakaoCategory, type PoiHit } from "./poi";
import { callFn } from "./tour";

/** a에 간 사람들이 이어서 b에 감 */
export type Rel = { a: string; b: string; kind: Exclude<Kind, "cafe">; sgg: string; rank: number };
export type Course = { recs: { rec: Rec; kind: Kind }[]; real: boolean }; // real: 티맵 기록으로 만든 코스 (아니면 가까운 곳끼리)

// 자료는 행정구역이 바뀌기 전 코드일 수 있어서, 지금 코드 → 예전 코드
const OLD: Record<string, string> = {
  12110: "46110", 12130: "46130", 12150: "46150", 12170: "46170", 12190: "46230", 12210: "29110", 12240: "29140", 12270: "29155", 12300: "29170", 12330: "29200",
  12710: "46710", 12720: "46720", 12730: "46730", 12740: "46770", 12750: "46780", 12760: "46790", 12770: "46800", 12780: "46810", 12790: "46820", 12800: "46830",
  12810: "46840", 12820: "46860", 12830: "46870", 12840: "46880", 12850: "46890", 12860: "46900", 12870: "46910",
  28125: "28110", 28155: "28110", 28275: "28260", 28290: "28260", 41591: "41590", 41593: "41590", 41595: "41590", 41597: "41590",
};
const JEJU: Record<string, string[]> = { "KR-50N": ["50110"], "KR-50E": ["50110", "50130"], "KR-50S": ["50130"], "KR-50W": ["50110", "50130"] };
/** 자료를 찾을 시군구 코드. 시·도 전체는 너무 넓어서 없음 */
function sggOf(code: string): string[] {
  if (JEJU[code]) return JEJU[code];
  if (isWhole(code)) return partsOf(code).map((c) => c.slice(3));
  if (code.startsWith("KR-50") && code.length === 13) return [code.slice(3, 8)];
  const c = pathOf(code).find((x) => /^KR-\d{5}$/.test(x));
  return c ? [c.slice(3)] : [];
}

const WEEK = 7 * 864e5;
/** 이 동네의 '이어서 많이 가는 곳'. 폰에 일주일 저장 (하루 1,000번 한도라 아껴 씀) */
export async function relations(code: string): Promise<Rel[]> {
  return (await Promise.all(sggOf(code).map(async (c) => {
    const k = `handdang-tour:rel:${c}`;
    try {
      const old = JSON.parse(localStorage.getItem(k) ?? "null");
      if (old && Date.now() - old.at < WEEK) return old.v as Rel[];
    } catch { /* 깨진 저장값은 새로 받기 */ }
    const items: [string, string, string, string, number][] = JSON.parse(await callFn("tour", { op: "related", codes: OLD[c] ? [c, OLD[c]] : [c] })).items;
    if (!Array.isArray(items)) throw new Error("서버 코드가 예전 것"); // 빈 결과로 저장하지 않게
    const v = items.filter((x) => x[2] === "관광지" || x[2] === "음식").map(([a, b, l, sgg, rank]): Rel => ({ a, b, kind: l === "음식" ? "food" : "spot", sgg, rank }));
    try { localStorage.setItem(k, JSON.stringify({ t: Date.now() + WEEK, at: Date.now(), v })); } catch { /* 저장 공간이 없으면 다음에 또 받음 */ }
    return v;
  }))).flat();
}

export const kindOfFood = (h: PoiHit): Kind => (/카페|커피|디저트|베이커리/.test(h.poi.category) ? "cafe" : "food");
const found = new Map<string, Promise<PoiHit | null>>();
/** 자료에는 위치가 없어서 카카오에서 찾음. 이름과 시군구가 모두 맞을 때만 */
function findPlace(name: string, sgg: string): Promise<PoiHit | null> {
  const k = `${sgg} ${name}`;
  if (!found.has(k)) {
    const p = searchKakao(k).then((xs) => xs.find((x) => bareName(x.name, sgg) === bareName(name, sgg) && sgg.split(" ").every((w) => x.poi.address.includes(w))) ?? null);
    p.catch(() => found.delete(k));
    found.set(k, p);
  }
  return found.get(k)!;
}

export type Tagged = { rec: Rec; kind: Kind };
/** 담은 곳과 이어서 많이 가는 곳들 (종류마다 3곳까지) */
export async function partners(pick: Pick, rels: Rel[]): Promise<Tagged[]> {
  const me = bareName(pick.hit.name, pick.hit.poi.address), is = (n: string) => bareName(n, pick.hit.poi.address) === me;
  const go = rels.filter((r) => is(r.a)).map((r) => ({ name: r.b, sgg: r.sgg, kind: r.kind, rank: r.rank }));
  const come = pick.kind === "spot" ? [] : rels.filter((r) => is(r.b)).map((r) => ({ name: r.a, sgg: r.sgg, kind: "spot" as const, rank: r.rank }));
  const best = [...go, ...come].sort((a, b) => a.rank - b.rank);
  const out: Tagged[] = [];
  for (const kind of ["spot", "food"] as const) {
    const hits = await Promise.all(best.filter((x) => x.kind === kind).slice(0, 3).map((x) => findPlace(x.name, x.sgg).catch(() => null)));
    for (const hit of hits) if (hit) out.push({ kind: kind === "food" ? kindOfFood(hit) : kind, rec: { hit: tidy(hit), from: pick.hit, why: `${nick(pick.hit.name)}${withJosa(nick(pick.hit.name))} 함께 많이 가요` } });
  }
  return out;
}
const tidy = (h: PoiHit): PoiHit => ({ ...h, caption: h.poi.category.split(" > ").at(-1) || h.caption });

/** 담은 곳 3km 안의 명소·식당·카페 (카카오 인기순) */
const around = new Map<string, Promise<Tagged[]>>();
export function nearPick(h: PoiHit): Promise<Tagged[]> {
  const k = `${h.lat},${h.lng}`;
  if (!around.has(k)) {
    around.set(k, Promise.all(([["spot", "AT4"], ["food", "FD6"], ["cafe", "CE7"]] as const).map(([kind, c]) =>
      searchKakaoCategory(c, h, 3000).then((xs) => xs.slice(0, 10).map((hit) => ({ kind, rec: { hit } }))).catch(() => []))).then((x) => x.flat()));
  }
  return around.get(k)!;
}

const steps = [1000, 3000, 7000];
/** 다른 칸에서 담은 곳을 기준으로 이 칸을 다시 줄 세움: 이어서 많이 가는 곳 → 1km → 3km → 7km (그 안에서는 인기순)
 *  only: 새 가게를 더하지 않고 원래 목록만 줄 세움 (노포 칸)
 *  같은 칸에서 담은 것은 기준에서 뺌 (누르는 순간 카드가 움직이지 않게) */
export function byPicks(list: Rec[], kind: Kind, picks: Pick[], extra: Tagged[], only = false): Rec[] {
  const from = picks.filter((p) => p.kind !== kind);
  if (!from.length) return list;
  const pool: Rec[] = [];
  const more = extra.filter((x) => x.kind === kind && (!x.rec.from || from.some((p) => p.hit === x.rec.from))).map((x) => x.rec);
  const mix = (x: Rec, mine = false) => {
    const i = pool.findIndex((y) => samePlace(y.hit, x.hit));
    if (i < 0) pool.push(x);
    else if (mine) pool[i] = { ...x, why: pool[i].why, from: pool[i].from }; // 원래 목록 쪽(사진 있음)에 이유만 옮김
  };
  more.filter((m) => m.from).forEach((x) => mix(x));
  list.forEach((x) => mix(x, true));
  more.forEach((x) => mix(x));
  if (only) pool.splice(0, pool.length, ...pool.filter((x) => list.some((y) => samePlace(y.hit, x.hit))));
  return pool.map((x, i) => {
    if (x.from) return { x, i, s: -1 };
    const p = from.reduce((a, b) => (distM(b.hit, x.hit) < distM(a.hit, x.hit) ? b : a)), d = distM(p.hit, x.hit);
    const s = steps.findIndex((m) => d <= m);
    return { x: { ...x, from: p.hit, why: s >= 0 && s < 2 ? `${nick(p.hit.name)}에서 가까워요` : x.why }, i, s: s < 0 ? steps.length : s };
  }).sort((a, b) => a.s - b.s || a.i - b.i).map((o) => o.x);
}

/** 처음 가는 지역의 추천 코스 (최대 3개): 많이 찾는 명소 → 이어서 많이 가는 식당 → 이어서 많이 가는 명소 */
export async function realCourses(rels: Rel[], spots: Rec[]): Promise<Course[]> {
  const score = new Map<string, number>(); // 여러 곳에서 이어서 많이 가는 명소일수록 높음
  for (const r of rels) if (r.kind === "spot") score.set(r.b, (score.get(r.b) ?? 0) + 1 / r.rank);
  const sites = [...new Set(rels.map((r) => r.a))].sort((a, b) => (score.get(b) ?? 0) - (score.get(a) ?? 0)).slice(0, 8);
  const used = new Set<string>(), out: Course[] = [];
  const pic = (hit: PoiHit): Rec => ({ ...(spots.find((s) => samePlace(s.hit, hit)) ?? { hit: tidy(hit) }), why: undefined });
  for (const a of sites) {
    if (out.length === 3) break;
    if (used.has(a)) continue;
    const mine = rels.filter((r) => r.a === a && r.b !== a && !used.has(r.b)).sort((x, y) => x.rank - y.rank);
    const first = await findPlace(a, rels.find((r) => r.b === a)?.sgg ?? mine[0]?.sgg ?? "").catch(() => null);
    if (!first) continue;
    const pickOne = async (kind: Rel["kind"]) => {
      for (const r of mine.filter((x) => x.kind === kind).slice(0, 4)) {
        const h = await findPlace(r.b, r.sgg).catch(() => null);
        if (h && !samePlace(h, first) && distM(h, first) < 25_000) return { h, r };
      }
      return null;
    };
    const [f, b] = await Promise.all([pickOne("food"), pickOne("spot")]);
    if (!f || !b) continue;
    [a, f.r.b, b.r.b].forEach((n) => used.add(n));
    out.push({ real: true, recs: [{ rec: pic(first), kind: "spot" }, { rec: pic(f.h), kind: kindOfFood(f.h) }, { rec: pic(b.h), kind: "spot" }] });
  }
  return out;
}

/** 이동 기록이 없는 지역: 인기 명소와 그 3km 안의 식당·카페 */
export async function nearCourses(spots: Rec[]): Promise<Course[]> {
  const used: Pick[] = [], out: Course[] = [];
  for (const s of spots.slice(0, 6)) {
    if (out.length === 3) break;
    if (used.some((p) => distM(p.hit, s.hit) < 500)) continue; // 바로 옆 명소로 비슷한 코스가 또 나오지 않게
    const xs = await nearPick(s.hit);
    const one = (kind: Kind) => xs.find((x) => x.kind === kind && !findPick(used, x.rec.hit));
    const f = one("food"), c = one("cafe");
    if (!f || !c) continue;
    const recs: Tagged[] = [{ rec: { ...s, why: undefined }, kind: "spot" }, f, c];
    // 하고 싶은 것을 여럿 골랐으면, 다른 것 하나를 가까운 데서 더 이어 감 (바다에 갔다가 시장)
    const mate = s.want && spots.filter((x) => x.want !== s.want && !findPick(used, x.hit) && distM(x.hit, s.hit) < 15000).sort((a, b) => distM(a.hit, s.hit) - distM(b.hit, s.hit))[0];
    if (mate) recs.push({ rec: { ...mate, why: undefined }, kind: "spot" });
    used.push(...recs.map((x) => ({ hit: x.rec.hit, kind: x.kind, code: "" })));
    out.push({ real: false, recs });
  }
  return out;
}

/** 일본: 이어서 걸을 만한(3km, 없으면 10km) 명소 서너 곳. 놀이공원은 하루가 다 가서 뺌 */
export function walkCourses(all: Rec[]): Course[] {
  const left = new Set(all.filter((x) => x.hit.poi.category !== "놀이공원")), out: Course[] = [];
  for (const far of [3000, 10_000]) for (const first of [...left]) {
    if (out.length === 3 || !left.has(first)) continue;
    const row = [first];
    while (row.length < 4) {
      const d = (x: Rec) => distM(row.at(-1)!.hit, x.hit), next = [...left].filter((x) => !row.includes(x) && d(x) <= far).sort((a, b) => d(a) - d(b))[0];
      if (!next) break;
      row.push(next);
    }
    if (row.length < 3) continue;
    row.forEach((x) => left.delete(x));
    out.push({ real: false, recs: row.map((rec) => ({ rec, kind: "spot" })) });
  }
  return out;
}

/** 이 달에 좋은 곳으로 만든 코스를 맨 앞에. 가까이에 많이 찾는 곳(spots)이 있으면 마지막에 들름. 겹치는 코스는 뺌 */
export async function withSeason(season: Rec[], rest: Course[], spots: Rec[]): Promise<Course[]> {
  const first = (await nearCourses(season))[0], at = first?.recs[0].rec.hit;
  const mate = first && spots.slice(0, 8).find((x) => !first.recs.some((y) => samePlace(x.hit, y.rec.hit) || y.rec.hit.name.startsWith(x.hit.name)) && distM(x.hit, at) < 15000);
  if (mate) first.recs.push({ rec: { ...mate, why: undefined }, kind: "spot" });
  return first ? [first, ...rest.filter((c) => !c.recs.some((x) => first.recs.some((y) => samePlace(x.rec.hit, y.rec.hit))))].slice(0, 3) : rest;
}

/** "부여" "수원 권선구"처럼 부를 이름 */
export const callName = (code: string) => (getRegion(code)?.name ?? "").replace(/(특별자치|특별|광역)[시도]$/, "").replace(/^(.+?)시(.+구)$/, "$1 $2").replace(/^(.{2,})[시군]$/, "$1");
