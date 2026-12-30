// 추천에서 고른 곳. '추가'하면 이 폰에만(own), '팀에 담기'를 누르면 팀이 함께 봄(marks 표의 wish). 이어진 동네끼리 한 여행으로 묶임
import { create } from "zustand";
import { liveQuery } from "dexie";
import { db, uid, type Mark } from "../data/db";
import { scoped } from "../data/scope";
import { cityOf, getRegion, isWhole, partsOf, pathOf } from "../geo/regions";
import { zoneOf } from "../geo/japan";
import { myId } from "./marks";
import { distM } from "./here";
import { samePlace, type PoiHit } from "./poi";
import { usePrefs } from "./store";

export type Kind = "spot" | "food" | "cafe";
/** code: 담을 때 보고 있던 동네 */
export type Pick = { hit: PoiHit; code: string; kind: Kind; img?: string; id?: string; author?: string; by?: string | null; own?: true };
export const keyOf = (h: PoiHit) => `${h.poi.source}:${h.poi.id}`;

/** 담은 곳 중 이 가게 (관광공사·카카오에서 따로 온 같은 곳도) */
export const findPick = (picks: Pick[], h: PoiHit) => picks.find((p) => samePlace(p.hit, h));

/** 담은 곳 중 가장 가까운 곳 (자기 자신은 빼고) */
export const closest = (picks: Pick[], h: PoiHit) => picks.filter((p) => !samePlace(p.hit, h)).reduce<Pick | null>((a, b) => (a && distM(a.hit, h) <= distM(b.hit, h) ? a : b), null);
/** 담은 곳에서 가까운 순. 담은 곳은 맨 앞 */
export function byDist<T extends { hit: PoiHit }>(list: T[], picks: Pick[]): T[] {
  const far = (x: T) => (picks.length ? Math.min(...picks.map((p) => (samePlace(p.hit, x.hit) ? 0 : distM(p.hit, x.hit)))) : 0);
  return list.map((x) => ({ x, d: far(x) })).sort((a, b) => a.d - b.d).map((o) => o.x);
}

type CartState = {
  picks: Pick[];
  links: [string, string][]; // 옆 동네로 넘어간 길 (권선구 → 영통구 → 기흥구를 한 여행으로)
  set: (picks: Pick[]) => void;
  /** 내가 고른 곳을 모두 팀에 담음 */
  share: () => void;
  link: (a: string, b: string) => void;
};
export const useCart = create<CartState>((set, get) => ({
  picks: [], links: [],
  set: (next) => {
    const before = get().picks;
    const picks = next.map((p) => (p.id ? p : { ...p, id: uid(), author: usePrefs.getState().author, by: myId(), own: true as const }));
    set((s) => ({ picks, links: picks.length ? s.links : [] }));
    keepOwn(picks);
    void save(before.filter((p) => !p.own), picks.filter((p) => !p.own));
  },
  share: () => get().set(get().picks.map((p) => (p.own ? { ...p, own: undefined } : p))),
  link: (a, b) => set((s) => (s.links.some(([x, y]) => (x === a && y === b) || (x === b && y === a)) ? s : { links: [...s.links, [a, b]] })),
}));

/** 팀에 담기 전에 고른 곳: 이 폰에만, 팀마다 따로 */
export const OWN = "handdang-mine";
function keepOwn(picks: Pick[]) { try { localStorage.setItem(scoped(OWN), JSON.stringify(picks.filter((p) => p.own))); } catch { /* 저장이 안 되면 켜 둔 동안만 */ } }
function ownPicks(): Pick[] { try { return JSON.parse(localStorage.getItem(scoped(OWN)) ?? "[]"); } catch { return []; } }

// 화면을 먼저 바꾸고 저장은 뒤에서. 저장이 다 끝나기 전에 온 옛 목록은 무시함
let saving = 0;
async function save(before: Pick[], after: Pick[]) {
  const now = Date.now();
  saving++;
  try {
    await db.transaction("rw", db.marks, async () => {
      // 둘이 따로 담은 같은 곳도 함께 뺌
      const gone = new Set(before.filter((p) => !after.some((x) => x.id === p.id)).map((p) => keyOf(p.hit)));
      if (gone.size) await db.marks.where("kind").equals("wish").filter((m) => !m.deletedAt && !!(m.data as Pick | null)?.hit && gone.has(keyOf((m.data as Pick).hit))).modify({ deletedAt: now, updatedAt: now });
      for (const [i, p] of after.entries()) if (!before.some((x) => x.id === p.id)) {
        const old = await db.marks.get(p.id!); // 되돌리기면 있던 것을 되살림
        await db.marks.put({ id: p.id!, kind: "wish", target: "", body: p.hit.name, data: { hit: p.hit, code: p.code, kind: p.kind, img: p.img }, author: p.author ?? "", createdBy: p.by ?? null, createdAt: old?.createdAt ?? now + i, // 담은 순서대로
          updatedAt: now, deletedAt: null });
      }
    });
  } finally { if (!--saving) load(await wishes()); }
}
const wishes = () => db.marks.where("kind").equals("wish").filter((m) => !m.deletedAt).sortBy("createdAt");
const shared = (p?: Pick) => (p?.own ? undefined : p);
function load(rows: Mark[]) {
  if (saving) return;
  const have = new Map(useCart.getState().picks.map((p) => [p.id, p]));
  // 있던 것은 같은 객체 그대로 (추천이 담은 곳을 객체로 견줌)
  const team = rows.filter((m) => (m.data as Pick | null)?.hit?.poi).filter((m, i, all) => all.findIndex((x) => keyOf((x.data as Pick).hit) === keyOf((m.data as Pick).hit)) === i).map((m) => shared(have.get(m.id)) ?? { ...(m.data as Pick), id: m.id, author: m.author, by: m.createdBy });
  // 내가 고른 곳을 다른 팀원이 먼저 담았으면 팀 것만 남김
  const picks = [...team, ...ownPicks().filter((p) => !team.some((t) => keyOf(t.hit) === keyOf(p.hit))).map((p) => have.get(p.id) ?? p)];
  if (picks.length !== have.size || picks.some((p) => !have.has(p.id))) useCart.setState({ picks });
}
liveQuery(wishes).subscribe({ next: load, error: (e) => console.warn("cart", e) });

let adj: Record<string, string[]> = {};
let loading: Promise<void> | null = null;
/** 맞닿은 동네 표 (scripts/build-adj.mjs) */
export function loadAdj(): Promise<void> {
  loading ??= fetch(`${import.meta.env.BASE_URL}geo/adj.json`).then((r) => r.json()).then((j) => { adj = j; }).catch(() => { loading = null; });
  return loading;
}

export const adjOf = () => Object.entries(adj);

/** 맞닿은 동네, 가까운 순. 시 전체에서 보면 옆도 시 단위로 */
export function neighbors(code: string): string[] {
  const at = (c: string) => { const [lng, lat] = getRegion(c)!.center; return { lat, lng }; };
  const own = partsOf(code), next = own.flatMap((c) => adj[c] ?? []).filter((c) => getRegion(c) && !own.includes(c));
  return [...new Set(isWhole(code) ? next.map(cityOf) : next)].sort((a, b) => distM(at(code), at(a)) - distM(at(code), at(b)));
}

/** 같은 곳이거나, 한쪽이 다른 쪽 안에 있거나, 맞닿아 있음 (크기가 다르면 큰 쪽에 맞춰 견줌) */
export function near(a: string, b: string): boolean {
  if (a.startsWith("JP-") && zoneOf(a)?.prefs.includes(b)) return true; // 일본은 같은 지방이면 한 여행 (오사카 + 교토)
  return partsOf(a).some((x) => partsOf(b).some((y) => {
    const pa = pathOf(x), pb = pathOf(y), n = Math.min(pa.length, pb.length) - 1;
    return pa[n] === pb[n] || !!adj[pa[n]]?.includes(pb[n]);
  }));
}

/** code와 한 여행으로 이어진 동네들 */
export function tripAround(code: string, picks: Pick[], links: [string, string][]): Set<string> {
  const all = new Set([...picks.map((p) => p.code), ...links.flat()]), picked = new Set(picks.map((p) => p.code).concat(code));
  const trip = new Set([code]);
  for (const a of trip) { // 도는 동안 늘어나는 것까지 이어서 봄
    for (const b of all) {
      if (!trip.has(b) && (links.some(([x, y]) => (x === a && y === b) || (x === b && y === a)) || (picked.has(a) && picked.has(b) && near(a, b)))) trip.add(b);
    }
  }
  return trip;
}
