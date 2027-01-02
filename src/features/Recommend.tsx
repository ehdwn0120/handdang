// 가고 싶은 곳 → 추천 (축제 · 꼭 가 볼 곳 · 식당 · 카페). 담은 곳으로 계획 만들기
import { useEffect, useMemo, useRef, useState } from "react";
import type { TripFull } from "../data/repo";
import { childLayerUrl, childrenOf, cityOf, getRegion, isWhole, partsOf, pathOf, shortSido, type Region, sidos } from "../geo/regions";
import { callPref, isLand, landOf } from "../geo/lands";
import { locate } from "../geo/locate";
import { byDist, closest, findPick, keyOf, loadAdj, near, neighbors, tripAround, useCart, type Kind } from "../lib/cart";
import { byPicks, callName, nearCourses, nearPick, partners, realCourses, relations, withSeason, type Course, type Rel, type Tagged } from "../lib/course";
import { distM, fmtDist } from "../lib/here";
import { myId } from "../lib/marks";
import { hasKakao, mapLink, nick, searchKakao, searchKakaoCategory, type PoiHit } from "../lib/poi";
import { back, go, useRoute } from "../lib/router";
import { emptyDraft, useDates, useDraft, usePrefs } from "../lib/store";
import { httpsImg, photoFor, tour, type TourItem, useBadPics } from "../lib/tour";
import { objJosa } from "../lib/josa";
import { PageBar, Check, KindIcon } from "../ui/bits";
import CartSheet from "./CartSheet";
import PlaceSheet from "./PlaceSheet";
import { PickTip } from "./Tips";
import Roulette from "./Roulette";
import Weekend from "./Weekend";
import Modes, { NoFit } from "./Modes";
import { famous, fitName, fitSpots, inSeason, monthOf, seasonSpots, useFit, type Want } from "../lib/fit";
import CourseRow from "./CourseRow";
import RoutePage, { groupsOf } from "./RoutePage";
import { inOrder } from "../lib/route";
import { firstVisits } from "../lib/stats";
import { CatSay } from "./Hud";
import "./recommend.css";

/** why: 이 가게를 고른 이유 (실제 근거만) */
export type Rec = { hit: PoiHit; img?: string; note?: string; badge?: string; why?: string; tourType?: string; want?: Want; season?: string; from?: PoiHit }; // season: "단풍 보기 좋은 때". from: 가까운(이어서 가는) 담은 곳. 거리를 여기서부터 잼
type Nopo = { n: string; a: string; r: string[] };

/** 백년가게 이름·주소로 카카오에서 찾기 (식당·카페만) */
async function findNopo(s: Nopo): Promise<PoiHit | null> {
  const gu = s.a.split(" ")[1] ?? "";
  const bare = (x: string) => x.replace(/\(.*?\)|\s|본점$/g, "");
  const hits = await searchKakao(s.n).catch(() => []);
  const h = hits.find((h) => /^(음식점|카페)/.test(h.caption) && h.poi.address.includes(gu)
    && (bare(h.name).includes(bare(s.n)) || bare(s.n).includes(bare(h.name))));
  return h ? { ...h, caption: h.poi.category.split(" > ").at(-1) || "음식점" } : null;
}
const key = keyOf;
const ymd = (s: string) => s.replaceAll("-", "");

export function fromTour(t: TourItem, why: string, note?: string): Rec {
  return {
    img: httpsImg(t.firstimage),
    note, why, tourType: t.contenttypeid,
    hit: {
      name: t.title, lat: Number(t.mapy), lng: Number(t.mapx), country: "KR", caption: t.addr1 ?? "",
      poi: { source: "tour", id: t.contentid, address: t.addr1 ?? "", category: "", phone: t.tel ?? "", url: "" },
    },
  };
}

export default function Recommend({ code, trips }: { code: string; trips: TripFull[] }) {
  const r = getRegion(code);
  const { dates } = useDates(), month = monthOf(dates[0]);
  const { picks, links, set: setPicks, link } = useCart();
  const [, ready] = useState(false);
  useEffect(() => { void loadAdj().then(() => ready(true)); }, []);
  const trip = tripAround(code, picks, links); // 지금 보는 동네와 이어진 여행. 떨어진 지역에서 담은 것은 따로
  const mineNow = picks.filter((p) => trip.has(p.code));
  const [manual, setManual] = useState<string[] | null>(null), seen = useRef<string[]>(undefined); // 직접 바꾼 순서, 경로 화면에서 마지막에 본 순서
  const inCart = (h: PoiHit) => findPick(mineNow, h);

  // 코스 추천 재료: 이 여행 동네들의 이어서 많이 가는 곳, 담은 곳 근처
  const [rels, setRels] = useState<Rel[] | null>(null);
  const [extra, setExtra] = useState<Record<string, Tagged[]>>({}); // 담은 곳마다
  const [courses, setCourses] = useState<Course[] | null>(null);
  const [byNear, setByNear] = useState<boolean | null>(null); // 가까운 순 ↔ 추천순. 고르기 전(null)에는 다른 종류를 담은 목록만 가까운 순
  const places = [...new Set([code, ...mineNow.map((p) => p.code)])].join();
  useEffect(() => {
    let live = true;
    Promise.all(places.split(",").map((c) => relations(c).catch((e) => { console.warn("related", e); return [] as Rel[]; })))
      .then((xs) => live && setRels(xs.flat()));
    return () => { live = false; };
  }, [places]);
  const pickKeys = mineNow.map((p) => key(p.hit)).join();
  useEffect(() => {
    if (!hasKakao || !rels) return;
    let live = true;
    for (const p of mineNow.slice(-6)) { // 많이 담아도 최근 6곳까지만 찾아봄
      void Promise.all([partners(p, rels).catch(() => []), nearPick(p.hit).catch(() => [])]).then((x) => live && setExtra((o) => ({ ...o, [key(p.hit)]: x.flat() })));
    }
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickKeys, rels]);
  // 옆 동네로 옮기면 담은 곳이 없어도 이어짐
  const last = useRef(code);
  useEffect(() => { if (last.current !== code && near(last.current, code)) link(last.current, code); last.current = code; }, [code, link]);
  const page = useRef<HTMLElement>(null);
  useEffect(() => { page.current?.scrollTo(0, 0); }, [code]); // 다른 동네는 맨 위부터
  const [spots, setSpots] = useState<Rec[] | null>(null);
  const [fests, setFests] = useState<Rec[] | null>(null);
  const [food, setFood] = useState<Rec[] | null>(null);
  const [cafe, setCafe] = useState<Rec[] | null>(null);
  const [nopo, setNopo] = useState<Rec[] | null>(null);
  const [saving, setSaving] = useState(false);
  const pop = useRoute().pop;
  const picking = pop === "area" || !!pop?.startsWith("area:"); // 제목 아래 지역 이름 → 지역 바꾸기

  const isCountry = code === "KR"; // 나라 전체면 시도부터 고르기
  usePickTip(isCountry, trips);
  const at = r && !isCountry ? { lng: r.center[0], lat: r.center[1] } : null;
  const radius = r ? reach(r) : 0;
  // 시 전체는 구마다 찾아 섞음 (한 원으로는 넓은 시의 가장자리가 빠지고, 한 구에 몰림)
  const each = <T,>(f: (at: { lng: number; lat: number }, radius: number, where: string) => Promise<T>) => Promise.all(partsOf(code).map((c) => {
    const g = getRegion(c)!;
    return f({ lng: g.center[0], lat: g.center[1] }, reach(g), isWhole(code) ? `${nearName(c, code)} ` : "카카오 ");
  }));

  // 두 분 기록: 가 본 곳 + 자주 가는 종류
  const mine = useMemo(() => {
    const been = new Set<string>();
    const kinds = new Map<string, number>();
    for (const t of trips) {
      if (t.status !== "confirmed") continue;
      for (const p of t.places) {
        if (!p.poi) continue;
        been.add(`${p.poi.source}:${p.poi.id}`);
        been.add(p.name);
        const k = kindOf(p.poi.category);
        if (k) kinds.set(k, (kinds.get(k) ?? 0) + 1);
      }
    }
    const top = [...kinds].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k);
    return { been, top, n: [...kinds.values()].reduce((a, b) => a + b, 0) };
  }, [trips]);
  const wasHere = (h: PoiHit) => mine.been.has(key(h)) || mine.been.has(h.name);
  // 같은 칸 안에서 자주 가는 종류를 앞으로 (원래 순서는 유지)
  const byTaste = (xs: Rec[]) => xs.map((x, i) => {
    const own = kindOf(x.hit.poi.category);
    const k = mine.n >= 3 && own && mine.top.includes(own) ? own : undefined;
    return { x: k ? { ...x, why: `우리가 자주 가는 ${k}` } : x, i, s: k ? 0 : 1 };
  }).sort((a, b) => a.s - b.s || a.i - b.i).map((o) => o.x);
  const kakaoRecs = (xs: PoiHit[], where: string) => xs.map((hit, i): Rec => ({ hit, why: `${where}검색 ${i + 1}번째` }));

  // 관광공사 자료를 못 받으면 카카오 '관광명소' 분류로 채움 (관광공사가 되살아나면 다시 관광공사 쪽)
  const spotsFromKakao = (ok: <T>(f: (x: T) => void) => (x: T) => void) => {
    if (!at || !hasKakao) return setSpots([]);
    each((at, radius, where) => searchKakaoCategory("AT4", at, radius).then((xs) => xs.map((hit, i): Rec => ({ hit, why: `${where}관광명소 ${i + 1}번째` }))))
      .then(ok((xs) => setSpots(mix(xs))))
      .catch(ok(() => setSpots([])));
  };

  useEffect(() => {
    if (!at) return;
    let live = true; // 지역을 바꾼 뒤 늦게 온 이전 지역 결과는 버림
    const ok = <T,>(f: (x: T) => void) => (x: T) => { if (live) f(x); };
    const list = (type: string, n: string, why: string) => each((at, radius) =>
      tour("locationBasedList2", { mapX: String(at.lng), mapY: String(at.lat), radius: String(Math.round(radius)), contentTypeId: type, arrange: "S", numOfRows: n }).then((xs) => xs.map((t) => fromTour(t, why))));
    const kakao = (type: "FD6" | "CE7") => each((at, radius, where) => searchKakaoCategory(type, at, radius).then((xs) => kakaoRecs(xs, where))).then((xs) => byTaste(mix(xs)));
    setSpots(null); setFood(null); setCafe(null);
    list("12", "15", "관광공사가 소개하는 관광지")
      .then(ok((xs) => (xs.some((x) => x.length) ? setSpots(mix(xs)) : spotsFromKakao(ok))))
      .catch(ok((e) => { console.warn("tour", e); spotsFromKakao(ok); }));
    // 식당: 관광공사 음식점(사진 있음)과 카카오를 번갈아
    Promise.all([
      list("39", "10", "관광공사가 소개하는 음식점").then(mix).catch(() => [] as Rec[]),
      hasKakao ? kakao("FD6").catch(() => [] as Rec[]) : Promise.resolve([] as Rec[]),
    ]).then(ok((xs) => setFood(mix(xs))));
    if (hasKakao) kakao("CE7").then(ok(setCafe)).catch(ok(() => setCafe([])));
    else setCafe([]);
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  // 조건을 고르면 명소와 코스를 조건이 분명한 곳으로 바꿈
  const on = useFit((s) => s.on), mode = on.length > 0, onKey = on.join();
  const [fit, setFit] = useState<Rec[] | null>(null);
  useEffect(() => {
    setFit(null);
    if (!mode || !spots || !at) return;
    let live = true;
    void (hasKakao ? fitSpots(on, code, at, radius, spots, month) : Promise.resolve([])).then((xs) => live && setFit(xs));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onKey, spots, month]);
  // 계절은 늘 반영
  const [season, setSeason] = useState<Rec[] | null>(null);
  useEffect(() => {
    setSeason(null);
    if (!at) return;
    let live = true;
    void (hasKakao ? seasonSpots(code, at, radius, month).catch(() => []) : Promise.resolve([])).then((xs) => live && setSeason(xs));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, month]);
  const best = useMemo(() => spots && season && inSeason(season, spots, month), [spots, season, month]);

  // 처음 가는 지역의 추천 코스: 이동 기록으로, 없으면 가까운 곳끼리
  const spotKey = best?.map((x) => key(x.hit)).join();
  useEffect(() => {
    setCourses(null); // 다른 지역 코스가 남지 않게
    if (!best || !rels || !hasKakao || (mode && !fit)) return;
    let live = true;
    (mode ? nearCourses(fit!) : realCourses(rels, best).then((xs) => (xs.length ? xs : nearCourses(best))).then((xs) => famous(code, at!, radius, month).then((top) => withSeason(season!, xs, top)))).then((xs) => live && setCourses(xs)).catch(() => live && setCourses([]));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spotKey, code, rels === null, onKey, fit]);

  // 노포: 이 지역 백년가게 중 카카오에서 찾은 식당·카페 (최대 5곳, 32곳까지만 찾아봄)
  useEffect(() => {
    if (!hasKakao || isCountry) return setNopo([]);
    let live = true;
    setNopo(null);
    (async () => {
      const all: Nopo[] = await fetch("nopo.json").then((x) => x.json());
      const zone = /^KR-50[A-Z]$/.test(code), areas = zone ? ["KR-50"] : partsOf(code); // 제주 구역은 제주 전체에서 찾아 위치로 거름
      const here = all.filter((s) => s.r.some((c) => areas.some((a) => c.startsWith(a) || (c.length > 5 && a.startsWith(c))))).slice(0, 32);
      const found: Rec[] = [];
      for (let i = 0; i < here.length && found.length < 5; i += 4) {
        for (const h of await Promise.all(here.slice(i, i + 4).map(findNopo))) if (h && found.length < 5 && (!zone || pathOf((await locate(h.lng, h.lat, "KR").catch(() => null)) ?? "").includes(code))) found.push({ hit: h, badge: "백년가게", why: "30년 넘게 이어 온 백년가게" });
      }
      if (live) setNopo(byTaste(found));
    })().catch(() => live && setNopo([]));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  // 고른 날짜에 열리는 축제 (가운데서 반경+20km 안)
  useEffect(() => {
    if (!at) return;
    let live = true;
    setFests(null);
    tour("searchFestival2", { eventStartDate: ymd(dates[0]), numOfRows: "300", arrange: "A" })
      .then((xs) => live && setFests(xs
        .filter((t) => (t.eventstartdate ?? "") <= ymd(dates[1]) && (t.eventenddate ?? "99999999") >= ymd(dates[0]))
        .filter((t) => distM(at, { lng: Number(t.mapx), lat: Number(t.mapy) }) <= radius + 20000)
        .slice(0, 3)
        .map((t) => fromTour(t, "고른 날짜에 열리는 축제", `${t.eventstartdate?.slice(4, 6)}.${t.eventstartdate?.slice(6)}–${t.eventenddate?.slice(4, 6)}.${t.eventenddate?.slice(6)}`))))
      .catch((e) => { console.warn("fest", e); if (live) setFests([]); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, dates[0], dates[1]]);

  if (r && isCountry) return <PickSido trips={trips} />;
  if (picking) return <PickSido from={r ? (r.level === 1 ? r.code : pathOf(r.code)[1] ?? null) : null} over trips={trips} />;
  if (!r || !at) return null;

  const toggle = ({ hit, img }: Rec, kind: Kind) => { const had = inCart(hit); setPicks(had ? picks.filter((p) => p !== had) : [...picks, { hit, img, code, kind }]); };
  const near1 = pickKeys.split(",").flatMap((k) => extra[k] ?? []);
  const sorted = (list: Rec[] | null, kind: Kind, only = false) => list && (byNear === false ? list : mineNow.some((p) => p.kind !== kind) ? byPicks(list, kind, mineNow, near1, only) : byNear ? byDist(list, mineNow) : list);
  // 함께 많이 가는 곳은 그 이유가 된 곳에서 잰 거리를 그대로 보여 줌
  const nearOf = (x: Rec) => (x.from && x.why?.includes("함께 많이") ? undefined : closest(mineNow, x.hit)?.hit);
  const count = (c: string) => picks.filter((p) => p.code === c).length;
  const city = cityOf(code), family = [...new Set([city, code, ...partsOf(city)])]; // 수원 전체 · 지금 보는 구 · 나머지 구
  const others = [...trip].filter((c) => !family.includes(c) && count(c));
  const nearby = neighbors(code).filter((c) => !others.includes(c) && !family.includes(c));

  async function savePlan() {
    setSaving(true);
    const pois = [];
    for (const h of inOrder(mineNow.map((p) => p.hit), seen.current)) {
      const rc = await locate(h.lng, h.lat, "KR").catch(() => null);
      pois.push({ name: h.name, regionCode: rc ?? partsOf(code)[0], lat: h.lat, lng: h.lng, poi: h.poi });
    }
    useDraft.getState().setDraft({ ...emptyDraft(), title: isWhole(code) && !pois.length ? `${callName(code)} 여행` : "", status: "draft", startDate: dates[0], endDate: dates[1], regionCodes: pois.length ? [] : partsOf(code), pois }, true);
    go({ rec: false, edit: "plan" }, { replace: true });
  }

  const lists: [Rec[] | null, Kind][] = [[fests, "spot"], [mode ? fit : sorted(best, "spot"), "spot"], [sorted(nopo, "food", true), "food"], [sorted(food, "food"), "food"], [sorted(cafe, "cafe"), "cafe"]];
  // 지금 이 지역 목록에 있는 가게만 열림 (다른 지역 가게가 남지 않게)
  const open = pop?.startsWith("place:")
    ? [...lists.flatMap(([l, kind]) => (l ?? []).map((rec) => ({ rec, kind }))), ...(courses ?? []).flatMap((c) => c.recs)].find((x) => `place:${key(x.rec.hit)}` === pop) : undefined;

  const more = (term: string) => `https://map.kakao.com/?q=${encodeURIComponent(`${r.name} ${term}`)}`;
  const section = (title: string, n: number, moreTerm?: string, hideEmpty = true) => {
    const [list, kind] = lists[n];
    if (list && list.length === 0 && hideEmpty) return null;
    const canSort = n > 0 && !(mode && n === 1) && mineNow.length > 0, isNear = byNear ?? mineNow.some((p) => p.kind !== kind);
    const shown = list && list.filter((x, i) => i < 5 || inCart(x.hit)); // 담은 카드는 밀려나도 보이게
    return (
      <section className="rec-sec">
        <div className="rec-head">
          <h3 aria-level={2}>{title}</h3>
          {canSort && <button className="rec-sort" onClick={() => setByNear(!isNear)} aria-label={`${isNear ? "추천순" : "가까운 순"}으로 바꾸기`}>{isNear ? "가까운 순" : "추천순"} ⇅</button>}
          {moreTerm && <a href={more(moreTerm)} target="_blank" rel="noopener noreferrer">더 보기 ›</a>}
        </div>
        {!shown ? <p className="muted rec-wait">찾는 중…</p> : shown.length === 0 ? <p className="muted rec-wait">지금은 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p> : (
          <div className="rec-row" key={`${code} ${key(shown[0].hit)}`}>{/* 앞에 새 추천이 오면 줄을 처음부터 보여 줌 */}
            {shown.map((x) => <Card key={key(x.hit)} rec={x} kind={kind} on={!!inCart(x.hit)} been={wasHere(x.hit)} from={x.from ?? at} near={nearOf(x)} onToggle={() => toggle(x, kind)} onOpen={() => go({ pop: `place:${key(x.hit)}` })} />)}
          </div>
        )}
      </section>
    );
  };

  return (
    <main ref={page} className={`page rec-page${picks.length ? " has-cart" : ""}`} aria-label={`${r.name} 추천`}>
      <div className="page-inner">
        <PageBar title={<button className="rec-title rec-title-btn" onClick={() => go({ pop: "area" })} aria-label="지역 바꾸기"><b>어디 갈까?</b><span>{placeLabel(r.code)} ▾</span></button>} />
        <Modes />
        {family.length + others.length + nearby.length > 1 && (
          <nav className="near" aria-label="옆 동네">
            <div className="near-row" key={code}>
              {family.map((c) => (c === code
                ? <span key={c} className="near-now" aria-current="page">{nearName(c, code)}{count(c) > 0 && <i>{count(c)}</i>}</span>
                : <button key={c} className={count(c) ? "has" : undefined} onClick={() => go({ region: c })}>{nearName(c, code)}{count(c) > 0 && <i>{count(c)}</i>}</button>))}
              {others.map((c) => <button key={c} className="has" onClick={() => go({ region: c })}>{nearName(c, code)}<i>{count(c)}</i></button>)}
              {nearby.map((c) => <button key={c} onClick={() => go({ region: c })}>{nearName(c, code)}</button>)}
            </div>
            <p>옆 동네로 옮겨도 추가한 곳은 그대로예요</p>
          </nav>
        )}
        {mine.n >= 3 && mine.top.length > 0 && <p className="rec-taste">자주 가는 <b>{mine.top.join("·")}</b>{objJosa(mine.top.at(-1)!)} 앞에 뒀어요</p>}

        {hasKakao && <CourseRow name={callName(code)} title={mode ? `${callName(code)}, ${fitName(on)}` : undefined} courses={courses} inCart={(h) => !!inCart(h)}
          onOpen={(x) => go({ pop: `place:${key(x.rec.hit)}` })}
          onAll={(c, on) => {
            const rest = picks.filter((p) => !mineNow.includes(p) || !c.recs.some((x) => inCart(x.rec.hit) === p));
            setPicks(on ? [...picks, ...c.recs.filter((x) => !inCart(x.rec.hit)).map((x) => ({ hit: x.rec.hit, img: x.rec.img, kind: x.kind, code }))] : rest);
          }} />}
        {section("이 날짜에 열리는 축제", 0)}
        {mode && fit?.length === 0 ? <section className="rec-sec no-fit"><NoFit /></section> : section(mode ? "조건에 맞는 곳" : "꼭 가 볼 곳", 1, mode ? undefined : "가볼만한곳", false)}
        {section("노포 · 백년가게", 2, "백년가게")}
        {section("식당", 3, "맛집")}
        {section("카페", 4, "카페")}
        <p className="muted rec-src">관광지·축제: 한국관광공사 (안 될 때는 카카오 관광명소) · 백년가게: 소상공인시장진흥공단 · 식당·카페: 카카오 (정확도순) · 함께 많이 가는 곳: 한국관광공사, 티맵 이동 기록</p>
      </div>
      <div className={`form-save${picks.length ? " with-cart" : ""}`}>
        {picks.length > 0 && (
          <button className="cart-bar" onClick={() => go({ pop: "cart" })}>
            <b>추가한 곳</b>
            <span>{mineNow.length ? [...family, ...others].filter((c) => trip.has(c) && count(c)).map((c) => `${nearName(c, code)} ${count(c)}`).join(" · ") : `다른 지역 ${picks.length}곳`}</span>
            <em>보기 ›</em>
          </button>
        )}
        <div className="save-two">
          {mineNow.length > 0 && <button className="btn btn-soft" onClick={() => go({ pop: "route" })}>경로 보기</button>}
          <button className="btn btn-primary" disabled={saving} onClick={savePlan}>{mineNow.length ? "계획 만들기" : `${callName(code)} 여행 계획 만들기`}</button>
        </div>
      </div>
      {pop === "pick-tip" && <PickTip />}
      {pop?.startsWith("route") && mineNow.length > 0 && <RoutePage groups={groupsOf(mineNow)} manualOf={() => manual} onManual={(_, ids) => setManual(ids)} onShown={(ids) => { seen.current = ids; }} foot={<button className="btn btn-primary" disabled={saving} onClick={savePlan}>추가한 {mineNow.length}곳으로 계획 만들기</button>} />}
      {pop === "cart" && <CartSheet code={code} trip={trip} />}
      {open && <PlaceSheet key={key(open.rec.hit)} rec={open.rec} from={nearOf(open.rec) ?? open.rec.from ?? at} base={nearOf(open.rec) ? nick(nearOf(open.rec)!.name) : open.rec.from ? nick(open.rec.from.name) : `${callName(code)} 중심`} been={wasHere(open.rec.hit)} on={!!inCart(open.rec.hit)} onToggle={() => toggle(open.rec, open.kind)} onClose={back} />}
    </main>
  );
}

/** 아직 담거나 계획을 만든 적이 없는 사람이 지역을 처음 고르면 한 번 */
export function usePickTip(skip: boolean, trips: TripFull[]) {
  const pop = useRoute().pop;
  useEffect(() => {
    if (skip || pop || localStorage.getItem("handdang-pick-tip")) return;
    localStorage.setItem("handdang-pick-tip", "1");
    const me = usePrefs.getState().author;
    if (!useCart.getState().picks.some((p) => p.by === myId()) && !trips.some((t) => t.status === "draft" && t.author === me)) go({ pop: "pick-tip" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skip]);
}

/** 기록의 분류 이름 → 자연스러운 말. 숙소는 '자주 가는 곳'에서 뺌 */
function kindOf(category: string): string | null {
  const k = category.split(" > ").at(-1)?.trim();
  if (!k) return null;
  if (/호텔|모텔|펜션|리조트|숙박|게스트하우스|캠핑|민박|hotel|hostel/i.test(k)) return null;
  if (/장소|관광|명소|공원|place|tourism|attraction|viewpoint/i.test(k)) return "명소";
  return k.split(",").at(-1)!;
}


/** 지역 크기에 맞춘 반경 (가운데 → 모서리), 1~20km */
const reach = ({ bbox: [w, s, e, n] }: Region) => Math.min(20000, Math.max(1500, distM({ lng: w, lat: s }, { lng: e, lat: n }) / 2));

/** 여러 목록을 번갈아 하나로. 같은 이름은 한 번만 */
function mix(lists: Rec[][]): Rec[] {
  const out = new Map<string, Rec>();
  for (let i = 0; i < Math.max(...lists.map((x) => x.length)); i++) for (const l of lists) {
    const n = l[i]?.hit.name.replace(/\s/g, "");
    if (n && !out.has(n)) out.set(n, l[i]);
  }
  return [...out.values()];
}

/** 시군구 이름 줄이기: 수원시 장안구 → 수원 장안구 */
function shortSgg(n: string) {
  const m = n.match(/^(.+?)시 (.+구)$/);
  return m ? `${m[1]} ${m[2]}` : n;
}

/** 옆 동네 줄에 쓰는 짧은 이름. 같은 시 안의 구는 구 이름만 (수원 영통구 → 영통구) */
function nearName(c: string, from: string) {
  const n = shortSgg(getRegion(c)?.name ?? "");
  if (cityOf(c) !== cityOf(from)) return n;
  return isWhole(c) ? `${callName(c)} 전체` : cityOf(c) === c ? n : n.split(" ")[1];
}
/** 담은 곳 묶음 이름: 경기 수원 권선구 / 예산군 광시면 */
export function placeName(c: string) {
  const r = getRegion(c);
  if (landOf(c)) return callPref(c);
  return r?.level === 3 && r.parent && !c.startsWith("KR-50") ? `${shortSgg(getRegion(r.parent)?.name ?? "")} ${r.name}` : placeLabel(c);
}

/** 제목 아래 지역 이름: 서울 / 서울 강남구 / (동은 이름 그대로) */
function placeLabel(code: string) {
  const r = getRegion(code);
  if (!r) return "";
  if (r.level === 1) return shortSido(r.name);
  if (code.startsWith("KR-50")) return r.name; // 제주 동쪽 …
  if (r.level === 2 && r.parent) return `${shortSido(getRegion(r.parent)?.name ?? "")} ${shortSgg(r.name)}`;
  return r.name;
}

/** 지역 고르기: 시도 → 구·시·군 (고를 게 2곳 이하면 바로 시도 추천)
 *  over 면 추천 화면 위에 덮어 쓰는 "지역 바꾸기". 어느 시도를 보는지는 주소(pop=area:시도)에 있어서 뒤로 가면 시도 목록 */
function PickSido({ from, over, trips }: { from?: string | null; over?: boolean; trips: TripFull[] }) {
  const fv = useMemo(() => firstVisits(trips), [trips]);
  const pop = useRoute().pop;
  const sido = pop?.startsWith("area:") ? pop.slice(5) || null : over ? from ?? null : null;
  const { picks } = useCart();
  if (pop?.startsWith("spin")) return <Roulette trips={trips} />;
  if (/^(weekend|dates|who|sky|want)$/.test(pop ?? "")) return <Weekend trips={trips} />; // 나머지는 그 화면의 네 칸에서 연 것
  const list = sidos();
  const sub = sido ? [...new Set(childrenOf(sido).filter((x) => childLayerUrl(x.code)).map((x) => x.code).sort().map(cityOf))].map((c) => getRegion(c)!) : []; // 구로 나뉜 시는 단추 하나로
  const pick = (c: string) => go({ region: c }, { replace: over });
  const tapSido = (c: string) => (childrenOf(c).length <= 2 ? pick(c) : go({ pop: `area:${c}` }));
  const sName = sido ? shortSido(getRegion(sido)?.name ?? "") : "";
  return (
    <main className={`page rec-page${over ? " rec-pick-over" : ""}`} aria-label="어디 갈까?">
      <div className="page-inner">
        <PageBar title={<div className="rec-title"><b>어디 갈까?</b>{sido && <span>{sName}</span>}</div>} />
        {!sido ? (
          <>
            <CatSay who="nabi" say="못 고르겠어? 하… 내가 골라 줄게." />
            {!over && (
              <div className="where-go">
                <button className="btn" onClick={() => go({ pop: "weekend" })}>코스 추천받기</button>
                <button className="btn" onClick={() => go({ pop: "spin" })}>룰렛 돌리기</button>
                {picks.length > 0 && <button className="where-cart" onClick={() => go({ pop: "cart" })}>가고 싶은 곳 {picks.length} ›</button>}
              </div>
            )}
            {!over && <h2 className="where-h">직접 고르기</h2>}
            <div className="sido-grid four">
              {list.map((x) => <button key={x.code} className="btn" onClick={() => tapSido(x.code)}>{shortSido(x.name)}</button>)}
            </div>
          </>
        ) : (
          <>
            <CatSay who="nabi" say={`${sName}? 나쁘지 않네. 어디로 갈래?`} />
            <button className="btn btn-primary sido-all" onClick={() => pick(sido)}>{sName} 전체</button>
            <div className="sido-grid">
              {sub.map((x) => <button key={x.code} className="btn" onClick={() => pick(x.code)}>{shortSgg(x.name)}{fv.has(x.code) && <i className="been-dot" role="img" aria-label="가 봤어요" />}</button>)}
            </div>
            {from && <button className="btn sido-other" onClick={() => go({ pop: "area:" })}>다른 시·도 고르기</button>}
          </>
        )}
      </div>
      {pop === "cart" && <CartSheet code="" trip={new Set(picks.map((p) => p.code))} />}
    </main>
  );
}

export function Card({ rec, kind, on, been, from, near, onToggle, onOpen }: { rec: Rec; kind: Kind; on: boolean; been: boolean; from: { lat: number; lng: number }; near?: PoiHit; onToggle: () => void; onOpen: () => void }) {
  const h = rec.hit;
  // 사진 없는 카카오 가게: 다음 이미지 검색 사진 (화면에 보일 때만 찾기)
  const [img, setImg] = useState(rec.img ?? ""), [flat, setFlat] = useState(false), bad = useBadPics(); // flat: 사진을 못 찾은 일본 카드는 한 줄로
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    if (rec.img || !box.current) return;
    let live = true;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      photoFor(h).then((ph) => { if (live) { if (ph) setImg(ph.uri); else setFlat(isLand(h.country)); } });
    }, { rootMargin: "200px" });
    io.observe(box.current);
    return () => { live = false; io.disconnect(); };
  }, [rec.img, h, bad]);
  const mapUrl = mapLink(h);
  return (
    <article ref={box} className={`rec-card${on ? " on" : ""}${flat ? " flat" : ""}`}>
      <div className="rec-img" onClick={onOpen} style={img ? { backgroundImage: `url(${img})` } : undefined}>
        {!img && <KindIcon kind={kind} size={flat ? 22 : 30} />}
        {been && !flat && <span className="rec-been">가 봤어요</span>}
        {rec.badge && <span className="rec-badge">{rec.badge}</span>}
        {img && !rec.img && <small className="rec-g">다음</small>}
      </div>
      <button className="rec-body" onClick={onOpen}>
        <b>{h.name}</b>
        {been && flat && <span className="rec-why">가 봤어요</span>}
        {near && <span className="rec-why tied rec-near">{nick(near.name)}에서 {fmtDist(distM(near, h))}</span>}
        {/* 카드마다 같은 말은 빼고 상세에서만 */}
        {rec.why && !(near && rec.why.endsWith("에서 가까워요")) && !rec.why.startsWith("관광공사가") && <span className={`rec-why${rec.from ? " tied" : ""}`}>{rec.why}</span>}
        <span className="muted">{rec.note ?? (isLand(h.country) ? h.caption : [!near && `${rec.from ? "거기서 " : ""}${fmtDist(distM(from, h))}`, h.caption.split(" ").slice(0, 2).filter((w) => w !== "·").map((w, i) => (i ? w : shortSido(w))).join(" ")].filter(Boolean).join(" · "))}</span>
      </button>
      <div className="rec-acts">
        {!flat && <a href={mapUrl} target="_blank" rel="noopener noreferrer">지도</a>}
        <button onClick={onToggle} aria-pressed={on}>{on ? <><Check size={14} /> 추가함</> : "추가"}</button>
      </div>
    </article>
  );
}
