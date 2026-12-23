// 추천에서 담은 곳. 앱을 켜 둔 동안 남아 있고, 이어진 동네끼리 한 여행으로 묶임
import { create } from "zustand";
import { getRegion, pathOf } from "../geo/regions";
import { distM } from "./here";
import { samePlace, type PoiHit } from "./poi";

export type Kind = "spot" | "food" | "cafe";
/** code: 담을 때 보고 있던 동네 */
export type Pick = { hit: PoiHit; code: string; kind: Kind; img?: string };
export const keyOf = (h: PoiHit) => `${h.poi.source}:${h.poi.id}`;

/** 담은 곳 중 이 가게 (관광공사·카카오에서 따로 온 같은 곳도) */
export const findPick = (picks: Pick[], h: PoiHit) => picks.find((p) => samePlace(p.hit, h));

type CartState = {
  picks: Pick[];
  links: [string, string][]; // 옆 동네로 넘어간 길 (권선구 → 영통구 → 기흥구를 한 여행으로)
  set: (picks: Pick[]) => void;
  link: (a: string, b: string) => void;
};
export const useCart = create<CartState>((set) => ({
  picks: [], links: [],
  set: (picks) => set((s) => ({ picks, links: picks.length ? s.links : [] })),
  link: (a, b) => set((s) => (s.links.some(([x, y]) => (x === a && y === b) || (x === b && y === a)) ? s : { links: [...s.links, [a, b]] })),
}));

let adj: Record<string, string[]> = {};
let loading: Promise<void> | null = null;
/** 맞닿은 동네 표 (scripts/build-adj.mjs) */
export function loadAdj(): Promise<void> {
  loading ??= fetch(`${import.meta.env.BASE_URL}geo/adj.json`).then((r) => r.json()).then((j) => { adj = j; }).catch(() => { loading = null; });
  return loading;
}

export const adjOf = () => Object.entries(adj);

/** 맞닿은 동네, 가까운 순 */
export function neighbors(code: string): string[] {
  const at = (c: string) => { const [lng, lat] = getRegion(c)!.center; return { lat, lng }; };
  return (adj[code] ?? []).filter((c) => getRegion(c)).sort((a, b) => distM(at(code), at(a)) - distM(at(code), at(b)));
}

/** 같은 곳이거나, 한쪽이 다른 쪽 안에 있거나, 맞닿아 있음 (크기가 다르면 큰 쪽에 맞춰 견줌) */
export function near(a: string, b: string): boolean {
  const pa = pathOf(a), pb = pathOf(b), n = Math.min(pa.length, pb.length) - 1;
  return pa[n] === pb[n] || !!adj[pa[n]]?.includes(pb[n]);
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
