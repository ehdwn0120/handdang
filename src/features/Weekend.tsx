// 안 가 본 곳 추천: 안 가 본 가까운 곳 하나와 하루 코스를 한 장으로
import { useEffect, useMemo, useRef, useState } from "react";
import type { TripFull } from "../data/repo";
import { childLayerUrl, childrenOf, cityOf, getRegion, shortSido } from "../geo/regions";
import { findPick, useCart } from "../lib/cart";
import { callName, nearCourses, realCourses, relations, withSeason, type Course } from "../lib/course";
import { famous, fitSpots, inSeason, monthOf, seasonSpots, useFit, type Fit } from "../lib/fit";
import { distM, fmtDist, getHere, type Here } from "../lib/here";
import { hasKakao, nick, searchKakaoCategory } from "../lib/poi";
import { fmtMin, review } from "../lib/route";
import { go } from "../lib/router";
import { firstVisits, sggKey } from "../lib/stats";
import { useDates, usePrefs } from "../lib/store";
import { tour } from "../lib/tour";
import { PageBar } from "../ui/bits";
import { useShape } from "../ui/RegionShape";
import { Thumb } from "./CartSheet";
import Modes, { NoFit } from "./Modes";
import { fromTour, type Rec } from "./Recommend";
import "./recommend.css";

const FAR_ISLE = /^KR-(28720|47940)$/; // 배로만 가는 섬(옹진·울릉)
const jeju = (p: Here) => p.lat < 33.7;
type From = { at: Here; name: string };
type Found = { code: string; course: Course };

/** 이 동네의 하루 코스 하나. 없으면 null */
async function courseIn(code: string, on: Fit[], m: number): Promise<Course | null> {
  const r = getRegion(code)!, at = { lng: r.center[0], lat: r.center[1] };
  const radius = Math.min(20000, Math.max(1500, distM({ lng: r.bbox[0], lat: r.bbox[1] }, { lng: r.bbox[2], lat: r.bbox[3] }) / 2));
  let spots: Rec[] = (await tour("locationBasedList2", { mapX: String(at.lng), mapY: String(at.lat), radius: String(Math.round(radius)), contentTypeId: "12", arrange: "S", numOfRows: "15" }).catch(() => [])).map((t) => fromTour(t, ""));
  if (!spots.length) spots = (await searchKakaoCategory("AT4", at, radius)).map((hit) => ({ hit }));
  if (on.length) return (await nearCourses(await fitSpots(on, code, at, radius, spots, m)))[0] ?? null;
  // 계절에 맞는 곳이 있으면 그것부터
  const [season, top] = await Promise.all([seasonSpots(code, at, radius, m).catch(() => []), famous(code, at, radius, m)]);
  const [now] = await withSeason(season, [], top);
  if (now) return now;
  spots = inSeason([], spots, m);
  const real = await realCourses(await relations(code).catch(() => []), spots).catch(() => []);
  return (real.length ? real : await nearCourses(spots))[0] ?? null;
}

export default function Weekend({ trips }: { trips: TripFull[] }) {
  const month = monthOf(useDates((s) => s.dates)[0]);
  const home = usePrefs((s) => s.home), on = useFit((s) => s.on), onKey = on.join();
  const [from, setFrom] = useState<From | null | undefined>();
  useEffect(() => {
    let live = true;
    void (async () => {
      if (home) return { at: home, name: "집" };
      const h = await getHere();
      if (h) return { at: h, name: "여기" };
      const last = trips.filter((t) => t.status === "confirmed").sort((a, b) => (b.startDate ?? "").localeCompare(a.startDate ?? ""))
        .flatMap((t) => t.places).map((p) => getRegion(p.regionCode)).find((r) => r && r.level > 1 && r.code.startsWith("KR"));
      return last ? { at: { lng: last.center[0], lat: last.center[1] }, name: `지난번 간 ${callName(last.code)}` } : null;
    })().then((f) => live && setFrom(f));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [home]);

  // 안 가 본 가까운 곳 열 곳. 시작하는 곳은 주마다 달라짐
  const pool = useMemo(() => {
    if (!from) return [];
    const fv = firstVisits(trips);
    const near = [...new Set(childrenOf("KR").flatMap((s) => childrenOf(s.code)).map((r) => cityOf(r.code)))].map((c) => getRegion(c)!).filter((r) => childLayerUrl(r.code) && !FAR_ISLE.test(r.code) && !fv.has(sggKey(r.code)))
      .map((r) => ({ code: r.code, at: { lng: r.center[0], lat: r.center[1] } })).filter((x) => jeju(x.at) === jeju(from.at))
      .sort((a, b) => distM(from.at, a.at) - distM(from.at, b.at)).slice(0, 10);
    const n = Math.floor(Date.now() / 6048e5) % (near.length || 1);
    return [...near.slice(n), ...near.slice(0, n)].map((x) => x.code);
  }, [from, trips]);

  const [i, setI] = useState(0);
  const [found, setFound] = useState<Found | null | undefined>(); // undefined: 찾는 중, null: 못 찾음
  const next = useRef(0);
  useEffect(() => {
    if (!pool.length) return;
    let live = true;
    setFound(undefined);
    void (async () => {
      // 코스가 안 나오는 동네는 건너뜀. 조건을 골랐으면 열 곳을 다 살펴봄 (세 곳씩 한꺼번에)
      const max = Math.min(on.length ? 10 : 3, pool.length);
      for (let k = 0; k < max; k += 3) {
        const codes = [0, 1, 2].filter((d) => k + d < max).map((d) => pool[(i + k + d) % pool.length]);
        const got = hasKakao ? await Promise.all(codes.map((c) => courseIn(c, on, month).catch(() => null))) : [];
        if (!live) return;
        const n = got.findIndex(Boolean);
        if (n >= 0) { next.current = i + k + n + 1; return setFound({ code: codes[n], course: got[n]! }); }
      }
      next.current = i + max;
      setFound(null);
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pool, i, onKey, month]);

  return (
    <main className="page paper rec-page" aria-label="안 가 본 곳 추천">
      <div className="page-inner">
        <PageBar title="안 가 본 곳 추천" />
        <Modes />
        {from === null ? (
          <div className="card wk wk-wait"><p>어디서 출발하는지 알려 주면<br />가까운 곳부터 골라 줄게요.</p><button className="btn" onClick={() => go({ home: true })}>집 정하기</button></div>
        ) : from && !pool.length ? (
          <div className="card wk wk-wait"><p>갈 수 있는 곳을 다 가 봤어요!<br />단골 동네에 한 번 더 가 볼까요?</p></div>
        ) : found === null ? (
          <div className="card wk wk-wait">
            {on.length ? <NoFit /> : <><p>지금은 코스를 불러오지 못했어요.</p><button className="btn" onClick={() => setI(next.current)}>다른 곳 보기</button></>}
          </div>
        ) : !found || !from ? (
          <div className="card wk wk-wait" role="status"><img src="./art/pose/run.webp" alt="" width={120} height={120} /><p>안 가 본 곳을 살펴보고 있어요</p></div>
        ) : <Plan key={found.code + found.course.recs[0].rec.hit.poi.id} found={found} from={from} onNext={() => setI(next.current)} />}
      </div>
    </main>
  );
}

function Plan({ found: { code, course }, from, onNext }: { found: Found; from: From; onNext: () => void }) {
  const shape = useShape(code), r = getRegion(code)!;
  const stops = course.recs.map(({ rec: { hit: h } }) => ({ name: h.name, lat: h.lat, lng: h.lng }));
  const [min, setMin] = useState<{ go: number; move: number; about?: boolean } | null>(null);
  useEffect(() => {
    let live = true;
    review(from.at, stops, true).then(({ legs }) => ({ go: legs[0].s / 60, move: legs.slice(1).reduce((n, l) => n + l.s, 0) / 60 }))
      // 도로 시간을 못 받으면 직선거리로 어림
      .catch(() => { const m = (a: Here, b: Here) => (distM(a, b) * 1.3) / 1000; return { go: m(from.at, stops[0]), move: stops.slice(1).reduce((n, s, i) => n + m(stops[i], s), 0), about: true }; })
      .then((x) => live && setMin(x));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const start = () => {
    const { picks, set } = useCart.getState();
    set([...picks, ...course.recs.filter((x) => !findPick(picks, x.rec.hit)).map((x) => ({ hit: x.rec.hit, img: x.rec.img, kind: x.kind, code }))]);
    go({ region: code, rec: true, pop: null }, { replace: true });
  };
  return (
    <article className="card wk" aria-label={`${r.name} 하루 코스`}>
      <div className="wk-head">
        {shape && <svg viewBox="-12 -12 324 324" aria-hidden="true"><path d={shape} /></svg>}
        <div>
          <small>처음 가는 곳</small>
          <h2>{callName(code)}</h2>
          <p>{shortSido(getRegion(r.parent)?.name ?? "")}{min && ` · ${from.name}에서 차로 ${min.about ? "약\u00a0" : ""}${fmtMin(min.go)}`}</p>
          {from.name.startsWith("지난번") && <button className="link-btn" onClick={() => go({ home: true })}>집에서 출발하기</button>}
        </div>
      </div>
      <ol>
        {course.recs.map((x, i) => (
          <li key={x.rec.hit.poi.id}>
            <Thumb hit={x.rec.hit} img={x.rec.img} kind={x.kind} />
            <span className="cart-name"><b>{nick(x.rec.hit.name)}</b><small>{{ spot: "명소", food: "식당", cafe: "카페" }[x.kind]}{x.rec.season && ` · ${x.rec.season}`}{i > 0 && ` · 앞 장소에서 ${fmtDist(distM(course.recs[i - 1].rec.hit, x.rec.hit))}`}</small></span>
          </li>
        ))}
      </ol>
      <p className="wk-why">{course.real ? "티맵으로 많이 이어서 간 곳들이에요. " : ""}{min && `${stops.length === 4 ? "네" : "세"} 곳 사이는 차로 ${min.about ? "약 " : ""}${fmtMin(min.move)}.`}{course.recs.some((x) => /눈썰매장|스키장|워터/.test(x.rec.hit.poi.category)) && " 여는 날은 가기 전에 확인해 주세요."}</p>
      <div className="wk-acts">
        <button className="btn btn-primary" onClick={start}>이 코스 담기</button>
        <button className="btn" onClick={onNext}>다른 곳 보기</button>
      </div>
    </article>
  );
}
