// 놀이 규칙: 땅 잇기와 퀘스트. 전부 여행 기록에서 계산하므로 따로 저장하지 않고, 가족이 같은 것을 봄
import { useEffect, useState } from "react";
import type { TripFull } from "../data/repo";
import { getRegion, shortSido } from "../geo/regions";
import { adjOf, loadAdj } from "./cart";
import { allSgg, firstVisits, sggKey, sggName } from "./stats";

const SGG = /^KR-\d{5}$/;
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

export type Quest = { id: string; title: string; got: number; need: number; region?: string };
/** 모든 퀘스트. 단계가 있는 것은 이룬 단계 전부와 다음 단계 하나 */
export function quests(trips: TripFull[]): { open: Quest[]; done: Quest[]; best: Quest[] } {
  const real = trips.filter((t) => t.status === "confirmed");
  const fv = firstVisits(real), keys = new Set(fv.keys());
  const list: Quest[] = [];
  const steps = (id: string, got: number, needs: number[], title: (n: number) => string) => {
    for (const need of needs) {
      list.push({ id: `${id}-${need}`, title: title(need), got: Math.min(got, need), need });
      if (got < need) break;
    }
  };
  const count = (s: string) => [...codes(s)].filter((k) => keys.has(k)).length;
  const perTrip = real.map((t) => new Set(t.places.flatMap((p) => p.regionPath.filter((x) => SGG.test(x)).map(sggKey))));
  const again = new Map<string, number>();
  for (const s of perTrip) for (const k of s) again.set(k, (again.get(k) ?? 0) + 1);

  steps("sea", count(COAST), [1, 3, 5, 10, 20, 40], (n) => `바다 있는 땅 ${n}곳`);
  steps("chain", chainOf(keys).lands.length, [2, 3, 5, 10, 20, 40, 80], (n) => `땅 ${n}곳 한 덩어리로 잇기`);
  steps("isle", count(ISLE), [1, 3, 5], (n) => `섬 땅 ${n}곳`);
  steps("land", keys.size, [1, 5, 10, 30, 50, 100, 150, 200], (n) => `우리 땅 ${n}곳`);
  steps("sido", [...allSgg().values()].filter((s) => [...s].some((k) => keys.has(k))).length, [3, 5, 8, 12, 16], (n) => `시·도 ${n}곳 밟아 보기`);
  steps("trip", Math.max(0, ...perTrip.map((s) => s.size)), [2, 3, 5], (n) => `한 번 여행에 땅 ${n}곳`);
  steps("again", Math.max(0, ...again.values()), [3, 5, 10], (n) => `단골 땅 만들기 (같은 곳 ${n}번)`);
  steps("season", new Set(real.filter((t) => t.startDate).map((t) => Math.floor((Number(t.startDate!.slice(5, 7)) % 12) / 3))).size, [4], () => "봄·여름·가을·겨울 여행 모으기");
  // 해마다 새로 시작하는 퀘스트
  const now = new Date().getFullYear(), years = new Set([now, ...[...fv.values()].filter((d) => !!d).map((d) => Number(d!.slice(0, 4)))]);
  for (const y of years) steps(`y${y}`, [...fv.values()].filter((d) => d?.startsWith(String(y))).length, [1, 3, 5, 10, 20], (n) => `${y}년 새 땅 ${n}곳`);
  for (const [code, set] of allSgg()) {
    const got = [...set].filter((k) => keys.has(k)).length;
    if (got && set.size > 1) list.push({ id: `all-${code}`, title: `${shortSido(getRegion(code)?.name ?? "")} 완전 정복`, got, need: set.size, region: code });
  }
  const done = list.filter((q) => q.got >= q.need);
  // 조금만 더 하면 되는 것부터. 지난해 퀘스트는 이룰 수 없으니 뺌
  const open = list.filter((q) => q.got < q.need && (!/^y\d/.test(q.id) || q.id.startsWith(`y${now}`)))
    .sort((a, b) => (a.need - a.got) - (b.need - b.got) || b.got / b.need - a.got / a.need);
  // 단계가 있는 것은 가장 높이 오른 도장 하나만 (id = 종류-단계)
  const best = [...new Map(done.map((q) => [q.id.startsWith("all-") ? q.id : q.id.split("-")[0], q])).values()];
  return { open, done, best };
}

export { sggName };
