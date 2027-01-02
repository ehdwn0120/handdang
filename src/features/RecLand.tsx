// 해외 어디 갈까?: 도시·지방 고르기 → 명소 추천과 코스 → 담은 곳으로 계획. 경로는 RoutePage에서
import { useEffect, useMemo, useRef, useState } from "react";
import type { TripFull } from "../data/repo";
import { getRegion, prefOf } from "../geo/regions";
import { byFame, callPref, landOf, shortPref, townsIn, zoneOf } from "../geo/lands";
import { byDist, findPick, keyOf, closest, tripAround, useCart } from "../lib/cart";
import { kindOfFood, walkCourses } from "../lib/course";
import { distM } from "../lib/here";
import { nick } from "../lib/poi";
import { eatsIn, naverUrl, spotsIn } from "../lib/shops";
import { inOrder } from "../lib/route";
import { back, go, useRoute } from "../lib/router";
import { emptyDraft, useDates, useDraft } from "../lib/store";
import { PageBar } from "../ui/bits";
import { Row } from "../ui/Pane";
import CartSheet from "./CartSheet";
import CourseRow from "./CourseRow";
import { CatSay } from "./Hud";
import PlaceSheet from "./PlaceSheet";
import { Card, usePickTip, type Rec } from "./Recommend";
import Roulette from "./Roulette";
import RoutePage, { groupsOf } from "./RoutePage";
import { PickTip } from "./Tips";

const at = (c: string) => { const [lng, lat] = getRegion(c)!.center; return { lng, lat }; };

export default function RecLand({ code, trips }: { code: string; trips: TripFull[] }) {
  if (useRoute().pop?.startsWith("spin")) return <Roulette trips={trips} />;
  return code[2] === "-" ? <Pref key={prefOf(code)} code={prefOf(code)} trips={trips} /> : <PickPref code={code} />;
}

/** 나라 전체면 도시와 지방, 지방이면 그 안의 현 */
function PickPref({ code }: { code: string }) {
  const { picks } = useCart(), pop = useRoute().pop, l = landOf(code)!, zone = l.zones.find((z) => z.code === code);
  const btn = (c: string, name: string) => <button key={c} className="btn" onClick={() => go({ region: c })}>{name}</button>;
  return (
    <main className="page rec-page" aria-label="어디 갈까?">
      <div className="page-inner">
        <PageBar title={<div className="rec-title"><b>어디 갈까?</b><span>{zone?.name ?? l.name}</span></div>} />
        <CatSay who="nabi" say={zone ? `${zone.name}? 나쁘지 않네. 어디로 갈래?` : "못 고르겠어? 하… 내가 골라 줄게."} />
        {zone ? (
          <section className="card set-card">
            {byFame(zone.prefs).map((c) => <Row key={c} label={townsIn(c).join(" · ")} sub={getRegion(c)!.name} onClick={() => go({ region: c })} />)}
          </section>
        ) : (
          <>
            <div className="where-go">
              <button className="btn wide" onClick={() => go({ pop: "spin" })}>룰렛 돌리기</button>
              {picks.length > 0 && <button className="where-cart" onClick={() => go({ pop: "cart" })}>가고 싶은 곳 {picks.length} ›</button>}
            </div>
            <h2 className="where-h">많이 가는 곳</h2>
            <div className={`sido-grid four${l.top.some((c) => callPref(c).length > 4) ? " long" : ""}`}>{l.top.slice(0, 12).map((c) => btn(c, callPref(c)))}</div>
            <h2 className="where-h">{l.zone}에서 고르기</h2>
            <div className="sido-grid four">{l.zones.filter((z) => z.prefs.length > 1).map((z) => btn(z.code, z.name))}</div>
          </>
        )}
      </div>
      {pop === "cart" && <CartSheet code="" trip={new Set(picks.map((p) => p.code))} />}
    </main>
  );
}

function Pref({ code, trips }: { code: string; trips: TripFull[] }) {
  const { picks, links, set } = useCart(), { dates } = useDates(), pop = useRoute().pop;
  const [spots, setSpots] = useState<Rec[] | null>(null), [failed, setFailed] = useState(false), [eats, setEats] = useState<Rec[]>([]), [all, setAll] = useState("");
  usePickTip(false, trips);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    Promise.all([spotsIn(code), eatsIn(code).catch(() => [])]).then(([a, b]) => { if (live.current) { setSpots(a.map((hit) => ({ hit }))); setEats(b.map((hit) => ({ hit, note: hit.poi.category.replace(/ 식당$/, "") }))); } }).catch(() => { if (live.current) { setFailed(true); setSpots([]); } });
    return () => { live.current = false; };
  }, [code]);
  // 코스마다 걸어갈 만한 식당 하나를 첫 명소 다음에
  const courses = useMemo(() => {
    const used = new Set<Rec>();
    return spots && walkCourses(spots).map((c) => {
      const far = (x: Rec) => distM(c.recs[0].rec.hit, x.hit), eat = eats.filter((x) => !used.has(x) && kindOfFood(x.hit) === "food" && far(x) < 1500).sort((a, b) => far(a) - far(b))[0];
      if (!eat) return c;
      used.add(eat);
      return { ...c, recs: [c.recs[0], { rec: eat, kind: "food" as const }, ...c.recs.slice(1)] };
    });
  }, [spots, eats]);
  const been = useMemo(() => new Set(trips.filter((t) => t.status === "confirmed").flatMap((t) => t.places).flatMap((p) => (p.poi ? [`${p.poi.source}:${p.poi.id}`, p.name] : []))), [trips]);
  const wasHere = (x: Rec) => been.has(keyOf(x.hit)) || been.has(x.hit.name);

  const name = callPref(code), towns = townsIn(code), trip = tripAround(code, picks, links), mine = picks.filter((p) => trip.has(p.code));
  const inCart = (x: Rec) => findPick(mine, x.hit), count = (c: string) => picks.filter((p) => p.code === c).length;
  const toggle = (x: Rec) => { const had = inCart(x); set(had ? picks.filter((p) => p !== had) : [...picks, { hit: x.hit, code, kind: eats.includes(x) ? kindOfFood(x.hit) : "spot" }]); };
  const beside = byFame(zoneOf(code)?.prefs ?? []).filter((c) => c !== code);
  const open = pop?.startsWith("place:") ? [...(spots ?? []), ...eats].find((x) => `place:${keyOf(x.hit)}` === pop) : undefined;
  const [near, setNear] = useState(false); // 담은 곳에서 가까운 순
  const sortBtn = mine.length > 0 && <button className="rec-sort" onClick={() => setNear(!near)} aria-label={`${near ? "추천순" : "가까운 순"}으로 바꾸기`}>{near ? "가까운 순" : "추천순"} ⇅</button>;
  const cards = (all0: Rec[], id: string) => {
    const list = near ? byDist(all0, mine) : all0;
    const shown = list.filter((x, i) => all.includes(id) || i < 6 || inCart(x)), more = list.length - shown.length;
    return <>
      <div className="rec-two">{shown.map((x) => <Card key={keyOf(x.hit)} rec={x} kind={id === "eat" ? kindOfFood(x.hit) : "spot"} on={!!inCart(x)} been={wasHere(x)} from={at(code)} near={closest(mine, x.hit)?.hit} onToggle={() => toggle(x)} onOpen={() => go({ pop: `place:${keyOf(x.hit)}` })} />)}</div>
      {more > 0 && <button className="btn rec-more" onClick={() => setAll(all + id)}>{more}곳 더 보기</button>}
    </>;
  };
  const ways = groupsOf([...mine.filter((p) => p.code === code), ...mine.filter((p) => p.code !== code)]); // 도시마다 따로: 지금 도시가 먼저
  const [manual, setManual] = useState<Record<string, string[] | null>>({}); // 직접 바꾼 순서
  const openNear = open && closest(mine, open.hit)?.hit;
  const savePlan = () => {
    const pois = ways.flatMap((g) => inOrder(g.hits, manual[g.id])).map((h) => ({ name: h.name, regionCode: prefOf(h.poi.id), lat: h.lat, lng: h.lng, poi: h.poi }));
    useDraft.getState().setDraft({ ...emptyDraft(), title: pois.length ? "" : `${name} 여행`, status: "draft", startDate: dates[0], endDate: dates[1], regionCodes: pois.length ? [] : [code], pois }, true);
    go({ rec: false, edit: "plan" }, { replace: true });
  };

  return (
    <main className={`page rec-page${picks.length ? " has-cart" : ""}`} aria-label={`${name} 추천`}>
      <div className="page-inner">
        <PageBar title={<button className="rec-title rec-title-btn" onClick={() => go({ region: code.slice(0, 2) })} aria-label="지역 바꾸기"><b>어디 갈까?</b><span>{towns.length ? towns.join(" · ") : shortPref(getRegion(code)!.name)} ▾</span></button>} />
        {beside.length > 0 && (
          <nav className="near" aria-label="옆 도시">
            <div className="near-row">
              <span className="near-now" aria-current="page">{name}{count(code) > 0 && <i>{count(code)}</i>}</span>
              {beside.map((c) => <button key={c} className={count(c) ? "has" : undefined} onClick={() => go({ region: c })}>{callPref(c)}{count(c) > 0 && <i>{count(c)}</i>}</button>)}
            </div>
            <p>옆 도시로 옮겨도 추가한 곳은 그대로예요</p>
          </nav>
        )}
        <CourseRow name={name} title={towns.length > 1 ? "처음이라면" : undefined} courses={courses} inCart={(h) => !!findPick(mine, h)} onOpen={(x) => go({ pop: `place:${keyOf(x.rec.hit)}` })}
          onAll={(c, on) => set(on ? [...picks, ...c.recs.filter((x) => !inCart(x.rec)).map((x) => ({ hit: x.rec.hit, code, kind: x.kind }))] : picks.filter((p) => !c.recs.some((x) => inCart(x.rec) === p)))} />
        <section className="rec-sec">
          <div className="rec-head"><h3 aria-level={2}>꼭 가 볼 곳</h3>{sortBtn}</div>
          {!spots ? <p className="muted rec-wait">찾는 중…</p> : !spots.length ? <p className="muted rec-wait">{failed ? "지금은 불러오지 못했어요. 잠시 뒤 다시 열어 주세요." : "아직 모아 둔 명소가 없어요."}</p> : cards(spots, "spot")}
        </section>
        {eats.length > 0 && (
          <section className="rec-sec">
            <div className="rec-head"><h3 aria-level={2}>널리 알려진 식당·카페</h3>{sortBtn}</div>
            {cards(eats, "eat")}
          </section>
        )}
        <section className="rec-sec">
          <div className="rec-head"><h3 aria-level={2}>{eats.length ? "다른 식당은" : "먹을 곳은"} 네이버에서</h3></div>
          <div className="sido-grid">{landOf(code)!.eats.map((x) => <a key={x} className="btn" href={naverUrl(`${x} 맛집`, code)} target="_blank" rel="noopener noreferrer">{x} ›</a>)}</div>
        </section>
        <p className="muted rec-src">거리는 직선거리예요 · {eats.length > 0 && "가게는 문 닫거나 옮겼을 수 있으니 가기 전에 지도에서 확인해 주세요 · 가게 위치: Overture Maps, Foursquare · "}명소 위치: OpenStreetMap · 사진: 다음 검색</p>
      </div>
      <div className={`form-save${picks.length ? " with-cart" : ""}`}>
        {picks.length > 0 && (
          <button className="cart-bar" onClick={() => go({ pop: "cart" })}>
            <b>추가한 곳</b><span>{mine.length ? [...trip].filter(count).map((c) => `${callPref(c)} ${count(c)}`).join(" · ") : `다른 지역 ${picks.length}곳`}</span><em>보기 ›</em>
          </button>
        )}
        <div className="save-two">
          {mine.length > 0 && <button className="btn btn-soft" onClick={() => go({ pop: "route" })}>경로 보기</button>}
          <button className="btn btn-primary" onClick={savePlan}>{mine.length ? "계획 만들기" : `${name} 여행 계획 만들기`}</button>
        </div>
      </div>
      {pop === "pick-tip" && <PickTip />}
      {pop?.startsWith("route") && mine.length > 0 && <RoutePage groups={ways} manualOf={(id) => manual[id] ?? null} onManual={(id, ids) => setManual({ ...manual, [id]: ids })} foot={<button className="btn btn-primary" onClick={savePlan}>추가한 {mine.length}곳으로 계획 만들기</button>} />}
      {pop === "cart" && <CartSheet code={code} trip={trip} />}
      {open && <PlaceSheet key={keyOf(open.hit)} rec={{ hit: open.hit }} from={openNear ?? at(code)} base={openNear ? nick(openNear.name) : ""} been={wasHere(open)} on={!!inCart(open)} onToggle={() => toggle(open)} onClose={back} />}
    </main>
  );
}
