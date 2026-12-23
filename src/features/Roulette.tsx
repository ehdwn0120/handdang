// 나비의 룰렛: 전국에서 시·도가 차례로 반짝이다 멈추고, 그 안으로 들어가 동네 하나를 고름
import { useEffect, useMemo, useRef, useState } from "react";
import type { TripFull } from "../data/repo";
import { childLayerUrl, childrenOf, getRegion, placePath, shortSido } from "../geo/regions";
import { distM } from "../lib/here";
import { back, go } from "../lib/router";
import { firstVisits, sggKey } from "../lib/stats";
import { usePrefs } from "../lib/store";
import { loadClay, tint } from "../map/clay";
import { Back } from "../ui/bits";
import { CatSay } from "./Hud";
import "./game.css";

const NEAR = 80_000; // "가까운 곳"의 직선거리
const css = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const rest = (ms: number) => new Promise((r) => setTimeout(r, ms));
const any = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];

export default function Roulette({ trips }: { trips: TripFull[] }) {
  const home = usePrefs((s) => s.home);
  const [fresh, setFresh] = useState(true);
  const [close, setClose] = useState(false);
  const [state, setState] = useState<"idle" | "spin" | "done">("idle");
  const [hit, setHit] = useState<string | null>(null);
  const [now, setNow] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const { been, base } = useMemo(() => {
    const real = trips.filter((t) => t.status === "confirmed");
    const last = [...real].sort((a, b) => (b.startDate ?? "").localeCompare(a.startDate ?? ""))
      .flatMap((t) => t.places).map((p) => getRegion(p.regionCode)).find((r) => r && r.level > 1 && r.code.startsWith("KR"));
    return {
      been: new Set([...firstVisits(real).keys(), ...real.flatMap((t) => t.places.flatMap((p) => placePath(p.regionCode)))]),
      base: home ?? (last ? { lng: last.center[0], lat: last.center[1] } : null),
    };
  }, [trips, home]);
  const seen = (c: string) => been.has(c) || been.has(sggKey(c));
  const pool = useMemo(() => childrenOf("KR").flatMap((s) => childrenOf(s.code)).filter((r) => childLayerUrl(r.code)
    && !(fresh && seen(r.code)) && !(close && base && distM(base, { lng: r.center[0], lat: r.center[1] }) > NEAR)).map((r) => r.code), [fresh, close, been, base]);

  /** 땅 그림. lit만 살구색 */
  const draw = async (key: string, lit: string | null) => {
    const c = await loadClay(key), to = canvas.current;
    if (!c || !to || !alive.current) return null;
    tint(c, (code) => (code === lit ? css("--pick-line") : seen(code) ? css("--v1") : css("--map-land")), css("--clay-base"));
    // 그림 둘레의 빈 바다는 잘라서 크게
    const w = c.art.width, h = c.art.height;
    let l = w, t = h, r = 0, b = 0;
    for (let y = 0; y < h; y += 3) for (let i = 0; i < w; i += 3) if (c.ids[(y * w + i) * 4]) { l = Math.min(l, i); r = Math.max(r, i); t = Math.min(t, y); b = Math.max(b, y); }
    const m = 24, W = r - l + m * 2, H = b - t + m * 2;
    if (to.width !== W || to.height !== H) { to.width = W; to.height = H; }
    const x = to.getContext("2d")!;
    x.clearRect(0, 0, to.width, to.height);
    x.drawImage(c.canvas, m - l, m - t);
    return c.codes;
  };
  useEffect(() => { if (state === "idle") void draw("KR", null); }, [state, been]);

  /** 점점 느려지다가 goal에서 멈춤 */
  const run = async (key: string, from: string[], goal: string, steps: number) => {
    let last = "";
    for (let i = 1; i <= steps && alive.current; i++) {
      const to = i === steps ? goal : any(from.filter((c) => c !== last && (i < steps - 1 || c !== goal))) ?? goal;
      last = to;
      if (!(await draw(key, to))) return;
      setNow(getRegion(to)?.name ?? "");
      await rest(60 + 300 * (i / steps) ** 3);
    }
    navigator.vibrate?.(20);
  };
  const spin = async () => {
    const goal = any(pool);
    if (!goal || state === "spin") return;
    setHit(null); setState("spin");
    const sido = goal.slice(0, 5), quick = matchMedia("(prefers-reduced-motion: reduce)").matches;
    await run("KR", [...new Set(pool.map((c) => c.slice(0, 5)))], sido, quick ? 1 : 16);
    await rest(quick ? 0 : 450);
    await run(sido, pool.filter((c) => c.startsWith(sido)), goal, quick ? 1 : Math.min(12, 3 + pool.filter((c) => c.startsWith(sido)).length));
    if (!alive.current) return;
    setHit(goal); setState("done");
  };

  const r = hit ? getRegion(hit) : null;
  return (
    <main className="spin" aria-label="나비 룰렛">
      <div className="page-bar">
        <button className="icon-btn" onClick={back} aria-label="뒤로"><Back /></button>
        <b>나비 룰렛</b>
        <span style={{ width: 44 }} />
      </div>
      <div className="spin-opts">
        <button aria-pressed={fresh} disabled={state === "spin"} onClick={() => setFresh(!fresh)}>안 가 본 곳만</button>
        {base && <button aria-pressed={close} disabled={state === "spin"} onClick={() => setClose(!close)}>{home ? "집에서 가까운 곳" : "지난번 간 곳 근처"}</button>}
      </div>
      <div className="spin-map"><canvas ref={canvas} aria-hidden="true" /></div>
      <div className="spin-foot" aria-live={state === "spin" ? "off" : "polite"}>
        {r ? <h2><small>{shortSido(getRegion(r.code.slice(0, 5))?.name ?? "")}</small>{r.name}</h2>
          : <CatSay who="nabi">{state === "spin" ? `음… ${now ? `${now}?` : "어디로 할까…"}` : pool.length ? `${pool.length}곳 중에 하나 골라 줄게.` : "여긴 벌써 다 가 봤잖아. 다른 걸로 골라."}</CatSay>}
        {r ? (
          <div className="spin-acts">
            <button className="btn" onClick={() => void spin()}>다시</button>
            <button className="btn btn-primary" onClick={() => go({ region: r.code, pop: null }, { replace: true })}>여기 볼래!</button>
          </div>
        ) : <button className="btn btn-primary" disabled={state === "spin" || !pool.length} onClick={() => void spin()}>돌리기</button>}
      </div>
    </main>
  );
}
