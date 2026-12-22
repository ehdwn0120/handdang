// 가고 싶은 곳 → 추천 (축제 · 꼭 가 볼 곳 · 식당 · 카페). 담은 곳으로 계획 만들기
import { useEffect, useMemo, useRef, useState } from "react";
import type { TripFull } from "../data/repo";
import { childLayerUrl, childrenOf, getRegion, pathOf } from "../geo/regions";
import { locate } from "../geo/locate";
import { distM, fmtDist } from "../lib/here";
import { hasKakao, searchKakao, searchKakaoCategory, type PoiHit } from "../lib/poi";
import { back, go, useRoute } from "../lib/router";
import { emptyDraft, nextWeekend, useDraft } from "../lib/store";
import { httpsImg, photoFor, tour, type TourItem } from "../lib/tour";
import { objJosa } from "../lib/josa";
import { Back, Check, Plus } from "../ui/bits";
import PlaceSheet from "./PlaceSheet";
import DatePick from "./DatePick";
import RouteBox from "./RouteBox";
import "./recommend.css";

/** why: 이 가게를 고른 이유 (실제 근거만) */
export type Rec = { hit: PoiHit; img?: string; note?: string; badge?: string; why?: string; tourType?: string };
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
const key = (h: PoiHit) => `${h.poi.source}:${h.poi.id}`;
const ymd = (s: string) => s.replaceAll("-", "");

function fromTour(t: TourItem, why: string, note?: string): Rec {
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
  const [dates, setDates] = useState<[string, string]>(nextWeekend);
  const [carts, setCarts] = useState<Record<string, Map<string, PoiHit>>>({}); // 담은 곳은 지역마다 따로 (돌아오면 그대로)
  const cart = carts[code] ?? new Map<string, PoiHit>();
  const [spots, setSpots] = useState<Rec[] | null>(null);
  const [fests, setFests] = useState<Rec[] | null>(null);
  const [food, setFood] = useState<Rec[] | null>(null);
  const [cafe, setCafe] = useState<Rec[] | null>(null);
  const [nopo, setNopo] = useState<Rec[] | null>(null);
  const [saving, setSaving] = useState(false);
  const pop = useRoute().pop;
  const picking = pop === "area" || !!pop?.startsWith("area:"); // 제목 아래 지역 이름 → 지역 바꾸기
  const [tourErr, setTourErr] = useState<string | null>(null); // 관광공사 실패 이유 (원인 찾는 동안 화면에 표시)

  const isCountry = code === "KR"; // 나라 전체면 시도부터 고르기
  const at = r && !isCountry ? { lng: r.center[0], lat: r.center[1] } : null;
  // 지역 크기에 맞춘 반경 (가운데 → 모서리), 1~20km
  const radius = r ? Math.min(20000, Math.max(1500, distM({ lng: r.bbox[0], lat: r.bbox[1] }, { lng: r.bbox[2], lat: r.bbox[3] }) / 2)) : 0;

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
    return { x: k ? { ...x, why: `두 분이 자주 가는 ${k}` } : x, i, s: k ? 0 : 1 };
  }).sort((a, b) => a.s - b.s || a.i - b.i).map((o) => o.x);
  const kakaoRecs = (xs: PoiHit[]) => xs.map((hit, i) => ({ hit, why: `카카오 검색 상위 ${i + 1}위` }));

  // 관광공사 자료를 못 받으면 카카오 '관광명소' 분류로 채움 (관광공사가 되살아나면 다시 관광공사 쪽)
  const spotsFromKakao = (ok: <T>(f: (x: T) => void) => (x: T) => void) => {
    if (!at || !hasKakao) return setSpots([]);
    searchKakaoCategory("AT4", at, radius)
      .then(ok((xs) => setSpots(xs.map((hit, i) => ({ hit, why: `카카오 관광명소 상위 ${i + 1}위` })))))
      .catch(ok(() => setSpots([])));
  };

  useEffect(() => {
    if (!at) return;
    let live = true; // 지역을 바꾼 뒤 늦게 온 이전 지역 결과는 버림
    const ok = <T,>(f: (x: T) => void) => (x: T) => { if (live) f(x); };
    const p = { mapX: String(at.lng), mapY: String(at.lat), radius: String(Math.round(radius)) };
    setSpots(null); setFood(null); setCafe(null);
    tour("locationBasedList2", { ...p, contentTypeId: "12", arrange: "S", numOfRows: "15" })
      .then(ok((xs) => (xs.length ? setSpots(xs.map((t) => fromTour(t, "관광공사가 소개하는 관광지"))) : spotsFromKakao(ok))))
      .catch(ok((e) => { console.warn("tour", e); setTourErr(String(e.message ?? e)); spotsFromKakao(ok); }));
    // 식당: 관광공사 음식점(사진 있음)과 카카오를 번갈아
    Promise.all([
      tour("locationBasedList2", { ...p, contentTypeId: "39", arrange: "S", numOfRows: "10" }).then((xs) => xs.map((t) => fromTour(t, "관광공사가 소개하는 음식점"))).catch(() => [] as Rec[]),
      hasKakao ? searchKakaoCategory("FD6", at, radius).then((xs) => byTaste(kakaoRecs(xs))).catch(() => [] as Rec[]) : Promise.resolve([] as Rec[]),
    ]).then(ok(([a, b]) => {
      const out: Rec[] = [];
      const seen = new Set<string>();
      const add = (x?: Rec) => { const n = x?.hit.name.replace(/\s/g, ""); if (x && n && !seen.has(n)) { seen.add(n); out.push(x); } };
      for (let i = 0; i < Math.max(a.length, b.length); i++) { add(a[i]); add(b[i]); }
      setFood(out);
    }));
    if (hasKakao) searchKakaoCategory("CE7", at, radius).then(ok((xs) => setCafe(byTaste(kakaoRecs(xs))))).catch(ok(() => setCafe([])));
    else setCafe([]);
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  // 노포: 이 지역 백년가게 중 카카오에서 찾은 식당·카페 (최대 5곳, 32곳까지만 찾아봄)
  useEffect(() => {
    if (!hasKakao || isCountry) return setNopo([]);
    let live = true;
    setNopo(null);
    (async () => {
      const all: Nopo[] = await fetch("nopo.json").then((x) => x.json());
      const zone = /^KR-50[A-Z]$/.test(code), area = zone ? "KR-50" : code; // 제주 구역은 제주 전체에서 찾아 위치로 거름
      const here = all.filter((s) => s.r.some((c) => c.startsWith(area) || (c.length > 5 && code.startsWith(c)))).slice(0, 32);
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
      .catch((e) => { if (live) { setTourErr(String(e.message ?? e)); setFests([]); } });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, dates[0], dates[1]]);

  if (r && isCountry) return <PickSido />;
  if (picking) return <PickSido from={r ? (r.level === 1 ? r.code : pathOf(r.code)[1] ?? null) : null} over />;
  if (!r || !at) return null;

  const toggle = (h: PoiHit) => setCarts((c) => {
    const n = new Map(c[code]);
    if (n.has(key(h))) n.delete(key(h)); else n.set(key(h), h);
    return { ...c, [code]: n };
  });

  async function savePlan() {
    setSaving(true);
    const pois = [];
    for (const h of cart.values()) {
      const rc = await locate(h.lng, h.lat, "KR").catch(() => null);
      pois.push({ name: h.name, regionCode: rc ?? code, lat: h.lat, lng: h.lng, poi: h.poi });
    }
    useDraft.getState().setDraft({ ...emptyDraft(), status: "draft", startDate: dates[0], endDate: dates[1], regionCodes: pois.length ? [] : [code], pois }, true);
    go({ rec: false, edit: "plan" }, { replace: true });
  }

  // 지금 이 지역 목록에 있는 가게만 열림 (다른 지역 가게가 남지 않게)
  const open = pop?.startsWith("place:") ? [fests, spots, nopo, food, cafe].flatMap((l) => l ?? []).find((x) => `place:${key(x.hit)}` === pop) : undefined;

  const more = (term: string) => `https://map.kakao.com/?q=${encodeURIComponent(`${r.name} ${term}`)}`;
  const section = (title: string, list: Rec[] | null, moreTerm?: string, hideEmpty = true) => {
    if (list && list.length === 0 && hideEmpty) return null;
    return (
      <section className="rec-sec">
        <div className="rec-head">
          <h3>{title}</h3>
          {moreTerm && <a href={more(moreTerm)} target="_blank" rel="noopener noreferrer">더 보기 ›</a>}
        </div>
        {!list ? <p className="muted rec-wait">찾는 중…</p> : list.length === 0 ? <p className="muted rec-wait">지금은 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.{tourErr && <><br /><small>관광공사 응답: {tourErr}</small></>}</p> : (
          <div className="rec-row">
            {list.slice(0, 5).map((x) => <Card key={key(x.hit)} rec={x} on={cart.has(key(x.hit))} been={wasHere(x.hit)} from={at} onToggle={() => toggle(x.hit)} onOpen={() => go({ pop: `place:${key(x.hit)}` })} />)}
          </div>
        )}
      </section>
    );
  };

  return (
    <main className="page paper rec-page" aria-label={`${r.name} 추천`}>
      <div className="page-inner">
        <div className="page-bar">
          <button className="icon-btn" onClick={back} aria-label="뒤로"><Back /></button>
          <button className="rec-title rec-title-btn" onClick={() => go({ pop: "area" })} aria-label="지역 바꾸기"><strong>어디 갈래요?</strong><span>{placeLabel(r.code)} ▾</span></button>
          <span style={{ width: 44 }} />
        </div>
        <DatePick value={dates} onChange={setDates} />
        {mine.n >= 3 && mine.top.length > 0 && <p className="rec-taste">자주 가신 <b>{mine.top.join("·")}</b>{objJosa(mine.top.at(-1)!)} 앞에 뒀어요</p>}

        {section("이 날짜에 열리는 축제", fests)}
        {section("꼭 가 볼 곳", spots, "가볼만한곳", false)}
        {section("노포 · 백년가게", nopo, "백년가게")}
        {section("식당", food, "맛집")}
        {section("카페", cafe, "카페")}
        <RouteBox key={code} stops={[...cart.values()].map((h) => ({ name: h.name, lat: h.lat, lng: h.lng }))} code={code} middle={{ name: r.name, ...at }} />
        <p className="muted rec-src">관광지·축제: 한국관광공사 (안 될 때는 카카오 관광명소) · 백년가게: 소상공인시장진흥공단 · 식당·카페: 카카오 (정확도순)</p>
      </div>
      <div className="form-save">
        <button className="btn btn-primary" style={{ width: "100%", maxWidth: 640 }} disabled={saving} onClick={savePlan}>
          {cart.size ? `담은 곳 ${cart.size}곳으로 계획 만들기` : "계획에 담기"}
        </button>
      </div>
      {open && <PlaceSheet key={key(open.hit)} rec={open} from={at} been={wasHere(open.hit)} on={cart.has(key(open.hit))} onToggle={() => toggle(open.hit)} onClose={back} />}
    </main>
  );
}

/** 기록의 분류 이름 → 자연스러운 말. 숙소는 '자주 가는 곳'에서 뺌 */
function kindOf(category: string): string | null {
  const k = category.split(" > ").at(-1)?.trim();
  if (!k) return null;
  if (/호텔|모텔|펜션|리조트|숙박|게스트하우스|캠핑|민박|hotel|hostel/i.test(k)) return null;
  if (/장소|관광|명소|공원|place|tourism|attraction|viewpoint/i.test(k)) return "명소";
  return k.split(",").at(-1)!;
}

/** 버튼용 짧은 시도 이름: 서울특별시 → 서울, 충청북도 → 충북, 전남광주통합특별시 → 전남·광주 */
export function shortSido(n: string) {
  const fix: Record<string, string> = { 전남광주통합특별시: "전남·광주", 충청북도: "충북", 충청남도: "충남", 경상북도: "경북", 경상남도: "경남", 전라남도: "전남", 전라북도: "전북" };
  return fix[n] ?? n.replace(/(특별자치시|특별자치도|특별시|광역시|도)$/, "");
}

/** 시군구 이름 줄이기: 수원시장안구 → 수원 장안구 */
function shortSgg(n: string) {
  const m = n.match(/^(.+?)시(.+구)$/);
  return m ? `${m[1]} ${m[2]}` : n;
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
function PickSido({ from, over }: { from?: string | null; over?: boolean }) {
  const pop = useRoute().pop;
  const sido = pop?.startsWith("area:") ? pop.slice(5) || null : over ? from ?? null : null;
  const list = childrenOf("KR").sort((a, b) => a.code.localeCompare(b.code));
  const sub = sido ? childrenOf(sido).filter((x) => childLayerUrl(x.code)).sort((a, b) => a.code.localeCompare(b.code)) : [];
  const pick = (c: string) => go({ region: c }, { replace: over });
  const tapSido = (c: string) => (childrenOf(c).length <= 2 ? pick(c) : go({ pop: `area:${c}` }));
  const sName = sido ? shortSido(getRegion(sido)?.name ?? "") : "";
  return (
    <main className={`page paper rec-page${over ? " rec-pick-over" : ""}`} aria-label="어디 갈래요?">
      <div className="page-inner">
        <div className="page-bar">
          <button className="icon-btn" onClick={back} aria-label="뒤로"><Back /></button>
          <div className="rec-title"><strong>어디 갈래요?</strong><span>{sido ? sName : "대한민국"}</span></div>
          <span style={{ width: 44 }} />
        </div>
        {!sido ? (
          <>
            <p className="muted" style={{ margin: "4px 0 14px", fontSize: 14 }}>가고 싶은 지역을 골라 주세요.</p>
            <div className="sido-grid">
              {list.map((x) => <button key={x.code} className="btn" onClick={() => tapSido(x.code)}>{shortSido(x.name)}</button>)}
            </div>
          </>
        ) : (
          <>
            <p className="muted" style={{ margin: "4px 0 14px", fontSize: 14 }}>{sName}에서 어디로 갈까요?</p>
            <button className="btn btn-primary sido-all" onClick={() => pick(sido)}>{sName} 전체</button>
            <div className="sido-grid">
              {sub.map((x) => <button key={x.code} className="btn" onClick={() => pick(x.code)}>{shortSgg(x.name)}</button>)}
            </div>
            {from && <button className="btn sido-other" onClick={() => go({ pop: "area:" })}>다른 시·도 고르기</button>}
          </>
        )}
      </div>
    </main>
  );
}

function Card({ rec, on, been, from, onToggle, onOpen }: { rec: Rec; on: boolean; been: boolean; from: { lat: number; lng: number }; onToggle: () => void; onOpen: () => void }) {
  const h = rec.hit;
  // 사진 없는 카카오 가게: 다음 이미지 검색 사진 (화면에 보일 때만 찾기)
  const [img, setImg] = useState(rec.img ?? "");
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    if (rec.img || !box.current) return;
    let live = true;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      photoFor(h.name, h.poi.address.split(" ").slice(0, 2).join(" ")).then((ph) => live && ph && setImg(ph.uri));
    }, { rootMargin: "200px" });
    io.observe(box.current);
    return () => { live = false; io.disconnect(); };
  }, [rec.img, h.name, h.poi.address]);
  const mapUrl = h.poi.url ? h.poi.url.replace(/^http:/, "https:") : `https://map.kakao.com/link/map/${encodeURIComponent(h.name)},${h.lat},${h.lng}`;
  return (
    <article ref={box} className={`rec-card${on ? " on" : ""}`}>
      <div className="rec-img" role="button" tabIndex={0} onClick={onOpen} style={img ? { backgroundImage: `url(${img})` } : undefined}>
        {!img && <span aria-hidden="true">{h.poi.source === "kakao" && !/관광|명소/.test(h.poi.category) ? (h.poi.category.includes("카페") ? "☕" : "🍽") : "📍"}</span>}
        {been && <span className="rec-been">가 봤어요</span>}
        {rec.badge && <span className="rec-badge">{rec.badge}</span>}
        {img && !rec.img && <small className="rec-g">다음</small>}
      </div>
      <div className="rec-body" role="button" tabIndex={0} onClick={onOpen}>
        <b>{h.name}</b>
        {rec.why && <span className="rec-why">{rec.why}</span>}
        <span className="muted">{rec.note ?? [h.caption.split(" ").slice(0, 2).join(" "), fmtDist(distM(from, h))].filter(Boolean).join(" · ")}</span>
      </div>
      <div className="rec-acts">
        {h.poi.phone && <a href={`tel:${h.poi.phone}`} aria-label={`${h.name} 전화`}>전화</a>}
        <a href={mapUrl} target="_blank" rel="noopener noreferrer">지도</a>
        <button onClick={onToggle} aria-pressed={on}>{on ? <><Check size={14} /> 담음</> : <><Plus size={14} /> 담기</>}</button>
      </div>
    </article>
  );
}
