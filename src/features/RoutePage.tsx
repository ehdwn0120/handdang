// 경로 화면: 약도 + 순서 + 길 안내. 추천 화면과 계획에서 같이 씀
import { useState, type ReactNode } from "react";
import { setPlaceOrder, type TripFull } from "../data/repo";
import type { Place } from "../data/db";
import { getRegion } from "../geo/regions";
import { callPref } from "../geo/japan";
import type { Here } from "../lib/here";
import type { PoiHit } from "../lib/poi";
import { idOf } from "../lib/route";
import { back, go, useRoute } from "../lib/router";
import { PageBar } from "../ui/bits";
import { useModal } from "../ui/Pane";
import RouteMap from "../map/RouteMap";
import RouteAbroad from "./RouteAbroad";
import RouteBox from "./RouteBox";

/** 한 번에 도는 묶음: 한국은 통째로, 일본은 도시마다, 다른 나라는 나라마다 */
export type RouteGroup = { id: string; label: string; hits: PoiHit[] };
export const groupId = (c: string) => (c.startsWith("JP-") ? c.slice(0, 5) : c.slice(0, 2));
const labelOf = (id: string) => (id.startsWith("JP-") ? callPref(id) : getRegion(id)?.name ?? id);
export const groupsOf = (xs: { code: string; hit: PoiHit }[]): RouteGroup[] => [...new Set(xs.map((x) => groupId(x.code)))]
  .map((id) => ({ id, label: labelOf(id), hits: xs.filter((x) => groupId(x.code) === id).map((x) => x.hit) }));

function Tabs({ groups, now, onPick }: { groups: RouteGroup[]; now: string; onPick: (id: string) => void }) {
  return groups.length < 2 ? null : (
    <nav className="near route-tabs" aria-label="도시"><div className="near-row">
      {groups.map((g) => <button key={g.id} className={g.id === now ? "near-now" : ""} aria-current={g.id === now} onClick={() => onPick(g.id)}>{g.label} {g.hits.length}</button>)}
    </div></nav>
  );
}

/** manualOf: 정해 둔 순서(idOf). saved: 계획에 저장된 순서를 바꾸는 중 */
export default function RoutePage({ groups, manualOf, onManual, onShown, saved, foot }: {
  groups: RouteGroup[]; manualOf: (group: string) => string[] | null; onManual: (group: string, ids: string[] | null) => void; onShown?: (ids: string[]) => void; saved?: boolean; foot?: ReactNode;
}) {
  const box = useModal<HTMLDivElement>(back), pop = useRoute().pop, g = groups.find((x) => `route:${x.id}` === pop) ?? groups[0];
  const way = { manual: manualOf(g.id), onManual: (ids: string[] | null) => onManual(g.id, ids), saved };
  return (
    <div ref={box} className={`page route-page${foot ? " has-foot" : ""}`} role="dialog" aria-modal="true" aria-label="경로">
      <div className="page-inner">
        <PageBar title="경로" />
        <Tabs groups={groups} now={g.id} onPick={(id) => go({ pop: `route:${id}` }, { replace: true })} />
        {g.id === "KR" ? <RouteBox stops={g.hits.map((h) => ({ name: h.name, lat: h.lat, lng: h.lng }))} onShown={onShown} {...way} /> : <RouteAbroad key={g.id} hits={g.hits} {...way} />}
      </div>
      {foot && <div className="form-save">{foot}</div>}
    </div>
  );
}

const spot = (p: Place) => p.poi && p.lat != null && p.lng != null;
/** 계획에 넣은 곳의 번호 (묶음마다 1부터). 자리를 모르는 곳은 번호가 없음 */
export const stopNo = (places: Place[], p: Place) => (spot(p) ? places.filter((x) => spot(x) && groupId(x.regionCode) === groupId(p.regionCode)).indexOf(p) + 1 : 0);

/** 계획 화면: 약도와 경로 보기. 여기서 바꾼 순서는 팀원에게도 같게 */
export function PlanRoute({ trip }: { trip: TripFull }) {
  const pop = useRoute().pop, [at, setAt] = useState("");
  const places = trip.places.filter(spot);
  const groups = groupsOf(places.map((p) => ({ code: p.regionCode, hit: { name: p.name, lat: p.lat!, lng: p.lng!, country: p.regionCode.slice(0, 2), poi: p.poi!, caption: "" } })));
  const g = groups.find((x) => x.id === at) ?? groups[0];
  const save = (id: string, ids: string[] | null) => ids && setPlaceOrder(places.filter((p) => groupId(p.regionCode) === id)
    .sort((a, b) => ids.indexOf(idOf(a as Here)) - ids.indexOf(idOf(b as Here))).map((p) => p.id));
  return (
    <>
      <Tabs groups={groups} now={g.id} onPick={setAt} />
      <RouteMap key={g.id} stops={g.hits} />
      <button className="btn btn-soft route-open" onClick={() => go({ pop: `route:${g.id}` })}>경로 보기</button>
      {pop?.startsWith("route") && <RoutePage groups={groups} manualOf={(id) => groups.find((x) => x.id === id)!.hits.map(idOf)} onManual={save} saved />}
    </>
  );
}
