// 가고 싶은 곳 → 추천 (축제 · 꼭 가 볼 곳 · 식당 · 카페). 담은 곳으로 계획 만들기
import { useEffect, useMemo, useState } from "react";
import type { TripFull } from "../data/repo";
import { getRegion } from "../geo/regions";
import { locate } from "../geo/locate";
import { distM, fmtDist } from "../lib/here";
import { hasKakao, searchKakao, searchKakaoCategory, type PoiHit } from "../lib/poi";
import { go } from "../lib/router";
import { emptyDraft, nextWeekend, useDraft } from "../lib/store";
import { httpsImg, tour, type TourItem } from "../lib/tour";
import { Back, Check, Plus } from "../ui/bits";
import RouteBox from "./RouteBox";
import "./recommend.css";

type Rec = { hit: PoiHit; img?: string; note?: string; badge?: string };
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

function fromTour(t: TourItem, note?: string): Rec {
  return {
    img: httpsImg(t.firstimage),
    note,
    hit: {
      name: t.title, lat: Number(t.mapy), lng: Number(t.mapx), country: "KR", caption: t.addr1 ?? "",
      poi: { source: "tour", id: t.contentid, address: t.addr1 ?? "", category: "", phone: t.tel ?? "", url: "" },
    },
  };
}

export default function Recommend({ code, trips }: { code: string; trips: TripFull[] }) {
  const r = getRegion(code);
  const [dates, setDates] = useState<[string, string]>(nextWeekend);
  const [cart, setCart] = useState<Map<string, PoiHit>>(new Map());
  const [spots, setSpots] = useState<Rec[] | null>(null);
  const [fests, setFests] = useState<Rec[] | null>(null);
  const [food, setFood] = useState<Rec[] | null>(null);
  const [cafe, setCafe] = useState<Rec[] | null>(null);
  const [nopo, setNopo] = useState<Rec[] | null>(null);
  const [saving, setSaving] = useState(false);

  const at = r ? { lng: r.center[0], lat: r.center[1] } : null;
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
        const k = p.poi.category.split(" > ").at(-1);
        if (k) kinds.set(k, (kinds.get(k) ?? 0) + 1);
      }
    }
    const top = [...kinds].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k);
    return { been, top, n: [...kinds.values()].reduce((a, b) => a + b, 0) };
  }, [trips]);
  const wasHere = (h: PoiHit) => mine.been.has(key(h)) || mine.been.has(h.name);
  // 같은 칸 안에서 자주 가는 종류를 앞으로 (원래 순서는 유지)
  const byTaste = (xs: Rec[]) => xs.map((x, i) => ({ x, i, s: mine.top.some((k) => x.hit.poi.category.includes(k)) ? 0 : 1 }))
    .sort((a, b) => a.s - b.s || a.i - b.i).map((o) => o.x);

  useEffect(() => {
    if (!at) return;
    const p = { mapX: String(at.lng), mapY: String(at.lat), radius: String(Math.round(radius)) };
    setSpots(null); setFood(null); setCafe(null);
    tour("locationBasedList2", { ...p, contentTypeId: "12", arrange: "S", numOfRows: "15" })
      .then((xs) => setSpots(xs.map((t) => fromTour(t)))).catch((e) => { console.warn("tour", e); setSpots([]); });
    if (hasKakao) {
      searchKakaoCategory("FD6", at, radius).then((xs) => setFood(byTaste(xs.map((hit) => ({ hit }))))).catch(() => setFood([]));
      searchKakaoCategory("CE7", at, radius).then((xs) => setCafe(byTaste(xs.map((hit) => ({ hit }))))).catch(() => setCafe([]));
    } else { setFood([]); setCafe([]); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  // 노포: 이 지역 백년가게 중 카카오에서 찾은 식당·카페 (최대 5곳, 32곳까지만 찾아봄)
  useEffect(() => {
    if (!hasKakao) return setNopo([]);
    let live = true;
    setNopo(null);
    (async () => {
      const all: Nopo[] = await fetch("nopo.json").then((x) => x.json());
      const here = all.filter((s) => s.r.some((c) => c.startsWith(code) || (c.length > 5 && code.startsWith(c)))).slice(0, 32);
      const found: Rec[] = [];
      for (let i = 0; i < here.length && found.length < 5; i += 4) {
        for (const h of await Promise.all(here.slice(i, i + 4).map(findNopo))) if (h && found.length < 5) found.push({ hit: h, badge: "백년가게" });
      }
      if (live) setNopo(byTaste(found));
    })().catch(() => live && setNopo([]));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  // 고른 날짜에 열리는 축제 (가운데서 반경+20km 안)
  useEffect(() => {
    if (!at) return;
    setFests(null);
    tour("searchFestival2", { eventStartDate: ymd(dates[0]), numOfRows: "300", arrange: "A" })
      .then((xs) => setFests(xs
        .filter((t) => (t.eventstartdate ?? "") <= ymd(dates[1]) && (t.eventenddate ?? "99999999") >= ymd(dates[0]))
        .filter((t) => distM(at, { lng: Number(t.mapx), lat: Number(t.mapy) }) <= radius + 20000)
        .slice(0, 3)
        .map((t) => fromTour(t, `${t.eventstartdate?.slice(4, 6)}.${t.eventstartdate?.slice(6)}–${t.eventenddate?.slice(4, 6)}.${t.eventenddate?.slice(6)}`))))
      .catch(() => setFests([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, dates[0], dates[1]]);

  if (!r || !at) return null;

  const toggle = (h: PoiHit) => setCart((c) => {
    const n = new Map(c);
    if (n.has(key(h))) n.delete(key(h)); else n.set(key(h), h);
    return n;
  });

  async function savePlan() {
    setSaving(true);
    const pois = [];
    for (const h of cart.values()) {
      const rc = await locate(h.lng, h.lat, "KR").catch(() => null);
      pois.push({ name: h.name, regionCode: rc ?? code, lat: h.lat, lng: h.lng, poi: h.poi });
    }
    useDraft.getState().setDraft({ ...emptyDraft(), status: "draft", startDate: dates[0], endDate: dates[1], regionCodes: pois.length ? [] : [code], pois });
    go({ rec: false, edit: "plan" }, { replace: true });
  }

  const more = (term: string) => `https://map.kakao.com/?q=${encodeURIComponent(`${r.name} ${term}`)}`;
  const section = (title: string, list: Rec[] | null, moreTerm?: string, hideEmpty = true) => {
    if (list && list.length === 0 && hideEmpty) return null;
    return (
      <section className="rec-sec">
        <div className="rec-head">
          <h3>{title}</h3>
          {moreTerm && <a href={more(moreTerm)} target="_blank" rel="noopener noreferrer">더 보기 ›</a>}
        </div>
        {!list ? <p className="muted rec-wait">찾는 중…</p> : list.length === 0 ? <p className="muted rec-wait">지금은 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p> : (
          <div className="rec-row">
            {list.slice(0, 5).map((x) => <Card key={key(x.hit)} rec={x} on={cart.has(key(x.hit))} been={wasHere(x.hit)} from={at} onToggle={() => toggle(x.hit)} />)}
          </div>
        )}
      </section>
    );
  };

  return (
    <main className="page paper rec-page" aria-label={`${r.name} 추천`}>
      <div className="page-inner">
        <div className="page-bar">
          <button className="icon-btn" onClick={() => history.back()} aria-label="뒤로"><Back /></button>
          <strong>{r.name}{josa(r.name)} 어때요?</strong>
          <span style={{ width: 44 }} />
        </div>
        <div className="rec-dates">
          <input className="input" type="date" value={dates[0]} onChange={(e) => e.target.value && setDates([e.target.value, e.target.value > dates[1] ? e.target.value : dates[1]])} />
          <span className="muted">–</span>
          <input className="input" type="date" value={dates[1]} min={dates[0]} onChange={(e) => e.target.value && setDates([dates[0], e.target.value])} />
        </div>
        {mine.n >= 3 && mine.top.length > 0 && <p className="rec-taste">두 분은 <b>{mine.top.join("·")}</b>을(를) 자주 가셨어요. 비슷한 곳을 앞에 뒀어요.</p>}

        {section("이 날짜에 열리는 축제", fests)}
        {section("꼭 가 볼 곳", spots, "가볼만한곳", false)}
        {section("노포 · 백년가게", nopo, "백년가게")}
        {section("식당", food, "맛집")}
        {section("카페", cafe, "카페")}
        <RouteBox stops={[...cart.values()].map((h) => ({ name: h.name, lat: h.lat, lng: h.lng }))} fallback={{ name: r.name, ...at }} />
        <p className="muted rec-src">관광지·축제: 한국관광공사 · 백년가게: 소상공인시장진흥공단 · 식당·카페: 카카오 (정확도순)</p>
      </div>
      <div className="form-save">
        <button className="btn btn-primary" style={{ width: "100%", maxWidth: 640 }} disabled={saving} onClick={savePlan}>
          {cart.size ? `담은 곳 ${cart.size}곳으로 계획 만들기` : `${r.name}만 계획에 담기`}
        </button>
      </div>
    </main>
  );
}

function Card({ rec, on, been, from, onToggle }: { rec: Rec; on: boolean; been: boolean; from: { lat: number; lng: number }; onToggle: () => void }) {
  const h = rec.hit;
  const mapUrl = h.poi.url ? h.poi.url.replace(/^http:/, "https:") : `https://map.kakao.com/link/map/${encodeURIComponent(h.name)},${h.lat},${h.lng}`;
  return (
    <article className={`rec-card${on ? " on" : ""}`}>
      <div className="rec-img" style={rec.img ? { backgroundImage: `url(${rec.img})` } : undefined}>
        {!rec.img && <span aria-hidden="true">{h.poi.source === "kakao" ? (h.poi.category.includes("카페") ? "☕" : "🍽") : "📍"}</span>}
        {been && <span className="rec-been">가 봤어요</span>}
        {rec.badge && <span className="rec-badge">{rec.badge}</span>}
      </div>
      <div className="rec-body">
        <b>{h.name}</b>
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

/** 받침 있으면 '은', 없으면 '는' */
function josa(w: string) {
  const c = w.charCodeAt(w.length - 1) - 0xac00;
  return c >= 0 && c < 11172 && c % 28 !== 0 ? "은" : "는";
}
