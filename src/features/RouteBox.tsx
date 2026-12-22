// 추천 화면 '가는 길' 칸: 출발지 · 빠른 길/경치 좋은 길 · 내비로 넘기기
import { go } from "../lib/router";
import { useEffect, useState } from "react";
import { getHere, type Here } from "../lib/here";
import { findScenic, MAX_DETOUR, openKakao, openNaver, planStops, type Scenic, type Stop } from "../lib/route";
import { usePrefs } from "../lib/store";

const NAV = { naver: "네이버 지도", kakao: "카카오내비" } as const;

export default function RouteBox({ stops, fallback }: { stops: Stop[]; fallback: Stop }) {
  const { home, nav, setNav } = usePrefs();
  const [from, setFrom] = useState<"here" | "home">("here");
  const [way, setWay] = useState<"fast" | "scenic">("fast");
  const [here, setHere] = useState<Here | null | undefined>(undefined); // undefined = 찾는 중
  const [scenic, setScenic] = useState<Scenic[] | null>(null);
  const [pick, setPick] = useState(0);
  const [ask, setAsk] = useState<null | "detour" | "nav">(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => { if (from === "here" && here === undefined) getHere().then(setHere); }, [from, here]);
  const origin = from === "home" ? home : here ?? null;
  const plan = planStops(origin ?? fallback, stops, fallback);
  const destKey = `${plan.dest.lat},${plan.dest.lng}`;

  useEffect(() => {
    if (way !== "scenic" || !origin) return;
    let live = true;
    setScenic(null); setPick(0);
    findScenic(origin, plan.dest).then((xs) => live && setScenic(xs)).catch(() => live && setScenic([]));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [way, origin?.lat, origin?.lng, destKey]);

  const chosen = way === "scenic" ? scenic?.[pick] ?? null : null;
  const final = planStops(origin ?? fallback, stops, fallback, chosen);

  async function launch(app: "naver" | "kakao") {
    setAsk(null); setErr(null);
    const start = from === "home" && home ? { name: "집", ...home } : null;
    try {
      if (app === "naver") {
        openNaver(final.dest, final.via, start);
        // 앱이 열리면 이 화면이 가려짐. 그대로면 앱이 없는 것
        setTimeout(() => { if (document.visibilityState === "visible") setErr("네이버 지도가 열리지 않았어요. 앱이 설치돼 있는지 확인하거나 설정에서 카카오내비로 바꿔 보세요."); }, 2500);
      }
      else await openKakao(final.dest, final.via, start);
    } catch { setErr("카카오내비를 열지 못했어요. 잠시 뒤 다시 눌러 주세요."); }
  }
  function startNav() {
    if (chosen && ask !== "detour") return setAsk("detour");
    if (!nav) return setAsk("nav");
    void launch(nav);
  }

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
                  <button key={s.name} role="radio" aria-checked={i === pick} onClick={() => { setPick(i); setAsk(null); }}>
                    <b>{s.name}</b><span>{s.kind} · 약 +{s.min}분</span>
                  </button>
                ))}
              </div>
            )
      )}

      <p className="route-sum">
        {final.via.length ? `${final.via.map((v) => v.name).join(" → ")} → ` : ""}<b>{final.dest.name}</b>
        {final.dropped > 0 && <><br /><span className="muted">내비에는 들를 곳을 3곳까지만 넣을 수 있어 {final.dropped}곳은 빠져요.</span></>}
      </p>

      {ask === "detour" && chosen && (
        <div className="route-ask">
          <p>약 +{chosen.min}분 더 걸려요. 그래도 이 길로 갈까요?</p>
          <div className="seg">
            <button aria-pressed onClick={() => { if (nav) void launch(nav); else setAsk("nav"); }}>이 길로 갈래요</button>
            <button onClick={() => { setWay("fast"); setAsk(null); }}>빠른 길로</button>
          </div>
        </div>
      )}
      {ask === "nav" && (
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
      {!ask && (
        <button className="btn" style={{ width: "100%", marginTop: 12 }} onClick={startNav}>
          {nav ? `${NAV[nav]}로 길 안내` : "길 안내 시작"}
        </button>
      )}
    </section>
  );
}
