// 추천 화면 '가는 길' 칸: 출발지 · 빠른 길/경치 좋은 길 · 동선 검토 · 내비로 넘기기
import { go } from "../lib/router";
import { useEffect, useState } from "react";
import { fmtDist, getHere, inKorea, type Here } from "../lib/here";
import { objJosa, toJosa } from "../lib/josa";
import { bestOrders, findOffice, findScenic, fmtMin, idOf, MAX_DETOUR, openKakao, openNaver, review, type Review, type Scenic, type Stop } from "../lib/route";
import { usePrefs } from "../lib/store";

const NAV = { naver: "네이버 지도", kakao: "카카오내비" } as const;
/** 내비가 한 번에 받는 곳: 경유지 3곳 + 도착지 */
const ONCE = 4;

export default function RouteBox({ stops, code, middle }: { stops: Stop[]; code: string; middle: Stop }) {
  const { home, nav, setNav } = usePrefs();
  const [from, setFrom] = useState<"here" | "home">("here");
  const [way, setWay] = useState<"fast" | "scenic">("fast");
  const [here, setHere] = useState<Here | null | undefined>(undefined); // undefined = 찾는 중
  const [scenic, setScenic] = useState<Scenic[] | null>(null);
  const [pick, setPick] = useState(0);
  const [askNav, setAskNav] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [office, setOffice] = useState<Stop | null | undefined>(undefined); // 담은 곳이 없을 때 갈 군청·구청
  const [extra, setExtra] = useState<Stop[]>([]); // 조언에서 '들르기' 한 곳
  const [skip, setSkip] = useState<string[]>([]); // '빼고 가기' 한 곳 (담은 목록에는 그대로)
  const [manual, setManual] = useState<string[] | null>(null); // 직접 바꾼 순서
  const [seen, setSeen] = useState<{ key: string; r: Review | null } | null>(null); // 검토 결과. r이 null이면 도로 시간을 못 받음
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (from === "here" && here === undefined) getHere().then(setHere); }, [from, here]);
  const empty = !stops.length;
  useEffect(() => {
    if (!empty || office !== undefined) return;
    let live = true;
    const found = (o: Stop | null) => { if (live) { live = false; setOffice(o); } };
    findOffice(code).then(found, () => found(null));
    const t = setTimeout(() => found(null), 6000); // 카카오가 답이 없어도 버튼이 막히지 않게
    return () => { live = false; clearTimeout(t); };
  }, [empty, office, code]);

  const origin = from === "home" ? home : here ?? null;
  const all = [...stops, ...extra.filter((x) => !stops.some((s) => idOf(s) === idOf(x)))];
  const picked = all.filter((s) => !skip.includes(idOf(s)));
  const base = picked.length ? picked : [office ?? middle];
  const start = origin ?? middle;
  const scenicTo = bestOrders(start, base)[0].at(-1)!;

  useEffect(() => {
    if (way !== "scenic" || !origin) return;
    let live = true;
    setScenic(null); setPick(0);
    findScenic(origin, scenicTo).then((xs) => live && setScenic(xs)).catch(() => live && setScenic([]));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [way, origin?.lat, origin?.lng, idOf(scenicTo)]);

  const chosen = way === "scenic" ? scenic?.[pick] ?? null : null;
  const going = chosen ? [...base.filter((s) => idOf(s) !== idOf(chosen)), chosen] : base;
  // 직접 바꾼 순서는 곳이 그대로일 때만 살아 있음 (더 담거나 빼면 다시 추천 순서로)
  const hand = manual?.length === going.length && going.every((s) => manual.includes(idOf(s))) ? manual.map((k) => going.find((s) => idOf(s) === k)!) : null;
  const key = JSON.stringify([start, (hand ?? going).map(idOf), !!hand]);
  const checked = seen?.key === key ? seen : null;
  const done = checked?.r ?? null;
  const order = done?.order ?? hand ?? bestOrders(start, going)[0];
  const now = order.slice(0, ONCE), later = order.slice(ONCE);
  const canCheck = !empty && !!origin && inKorea(origin);

  async function check() {
    setBusy(true); setErr(null);
    const r = await review(start, hand ?? going, !!hand, chosen).catch((e) => { console.warn("route", e); return null; });
    setSeen({ key, r }); setBusy(false);
  }
  async function launch(app: "naver" | "kakao") {
    setAskNav(false); setErr(null);
    const s = from === "home" && home ? { name: "집", ...home } : null;
    const dest = now.at(-1)!, via = now.slice(0, -1);
    try {
      if (app === "naver") {
        openNaver(dest, via, s);
        // 앱이 열리면 이 화면이 가려짐. 그대로면 앱이 없는 것
        setTimeout(() => { if (document.visibilityState === "visible") setErr("네이버 지도가 열리지 않았어요. 앱이 설치돼 있는지 확인하거나 설정에서 카카오내비로 바꿔 보세요."); }, 2500);
      }
      else await openKakao(dest, via, s);
    } catch { setErr("카카오내비를 열지 못했어요. 잠시 뒤 다시 눌러 주세요."); }
  }
  function startNav() {
    if (canCheck && !checked) return void check(); // 먼저 동선을 보여 주고, 한 번 더 누르면 출발
    if (!nav) return setAskNav(true);
    void launch(nav);
  }
  const up = (i: number) => { const ks = order.map(idOf); [ks[i - 1], ks[i]] = [ks[i], ks[i - 1]]; setManual(ks); };
  const drop = (s: Stop) => {
    if (chosen && idOf(s) === idOf(chosen)) return setWay("fast");
    if (extra.some((x) => idOf(x) === idOf(s))) return setExtra((xs) => xs.filter((x) => idOf(x) !== idOf(s)));
    setSkip((ks) => [...ks, idOf(s)]);
  };
  const out = stops.filter((s) => skip.includes(idOf(s)));
  const waiting = empty && office === undefined;

  return (
    <section className="rec-sec route-box">
      <div className="rec-head"><h3>가는 길</h3></div>
      <div className="route-line">
        <span>출발</span>
        <div className="seg">
          <button aria-pressed={from === "here"} onClick={() => setFrom("here")}>지금 위치</button>
          <button aria-pressed={from === "home"} onClick={() => setFrom("home")} disabled={!home}>집</button>
        </div>
      </div>
      {!home && <p className="route-note">집에서 출발하려면 <button className="link-btn" onClick={() => go({ home: true })}>집 주소 넣기</button></p>}
      {from === "here" && here === null && <p className="route-note">지금 위치를 알 수 없어요. 위치 권한을 켜 주세요.</p>}
      <div className="route-line">
        <span>길</span>
        <div className="seg">
          <button aria-pressed={way === "fast"} onClick={() => setWay("fast")}>빠른 길</button>
          <button aria-pressed={way === "scenic"} onClick={() => setWay("scenic")} disabled={!origin}>경치 좋은 길</button>
        </div>
      </div>

      {way === "scenic" && origin && (
        !scenic ? <p className="route-note">가는 길에 들를 경치 좋은 곳을 찾는 중…</p>
          : scenic.length === 0 ? <p className="route-note">{MAX_DETOUR}분 안에 들를 만한 경치 좋은 곳이 없어요. 빠른 길로 안내할게요.</p>
            : (
              <div className="route-opts" role="radiogroup" aria-label="들를 곳">
                {scenic.map((s, i) => (
                  <button key={s.name} role="radio" aria-checked={i === pick} onClick={() => setPick(i)}>
                    <b>{s.name}</b><span>{s.kind} · 약 +{s.min}분</span>
                  </button>
                ))}
              </div>
            )
      )}

      {empty && !waiting && (
        <p className="route-sum">추가한 곳이 없어서 <b>{office ? office.name : `${middle.name} 가운데`}</b>{office ? toJosa(office.name) : "로"} 안내해요. 가고 싶은 곳을 추가하면 그곳으로 안내할게요.</p>
      )}
      {(!empty || chosen) && (
        <ol className="route-list">
          {order.map((s, i) => (
            <li key={idOf(s)}>
              <i>{i + 1}</i>
              <span><b>{s.name}</b>{done && <small>{i ? "앞 장소에서" : "출발해서"} {fmtMin(done.legs[i].s / 60)} · {fmtDist(done.legs[i].m)}</small>}</span>
              {i > 0 && <button onClick={() => up(i)} disabled={busy} aria-label={`${s.name} 앞으로 옮기기`}>↑</button>}
            </li>
          ))}
        </ol>
      )}
      {out.length > 0 && <p className="route-note flat">뺀 곳: {out.map((s) => s.name).join(", ")} <button className="link-btn" onClick={() => setSkip([])}>다시 넣기</button></p>}
      {hand && <p className="route-note flat">직접 정한 순서예요. <button className="link-btn" onClick={() => setManual(null)}>추천 순서로</button></p>}
      {later.length > 0 && <p className="route-note flat">내비에는 한 번에 {ONCE}곳까지만 넣을 수 있어요. {later.map((s) => s.name).join(", ")}{objJosa(later.at(-1)!.name)} 빼고 먼저 안내해요.</p>}

      {done && (
        <div className="route-ask" role="status">
          <p>모두 {fmtMin(done.legs.reduce((x, l) => x + l.s, 0) / 60)} · {fmtDist(done.legs.reduce((x, l) => x + l.m, 0))}{!done.tips.length && " · 동선이 좋아요"}</p>
          {done.tips.map((t) => (
            <div className="route-tip" key={t.kind}>
              {t.kind === "far"
                ? <span><b>{t.stop.name}</b>{objJosa(t.stop.name)} 들르면 {fmtMin(t.min)} 더 걸려요.</span>
                : <span>{t.from}에서 {t.to}까지 {fmtMin(t.leg)}이에요. 중간에 <b>{t.stop.name}</b> 들르는 건 어때요? {fmtMin(t.min)} 더 걸려요.</span>}
              <button onClick={() => (t.kind === "far" ? drop(t.stop) : setExtra((xs) => [...xs, t.stop]))}>{t.kind === "far" ? "빼고 가기" : "들르기"}</button>
            </div>
          ))}
        </div>
      )}
      {checked && !done && <p className="route-note flat">실제 도로 시간을 불러오지 못했어요. 순서는 직선거리로 정했어요.</p>}

      {askNav && (
        <div className="route-ask">
          <p>어떤 앱으로 안내할까요? 한 번 고르면 기억해요.</p>
          <div className="seg">
            {(["naver", "kakao"] as const).map((a) => (
              <button key={a} onClick={() => { setNav(a); void launch(a); }}>{NAV[a]}</button>
            ))}
          </div>
        </div>
      )}
      {err && <p className="hint">{err}</p>}
      {!askNav && (
        <button className="btn" style={{ width: "100%", marginTop: 12 }} onClick={startNav} disabled={busy || waiting}>
          {busy ? "실제 도로로 동선을 보는 중…" : waiting ? "안내할 곳을 찾는 중…" : canCheck && !checked ? "동선 보고 길 안내" : nav ? `${NAV[nav]}로 길 안내` : "길 안내 시작"}
        </button>
      )}
    </section>
  );
}
