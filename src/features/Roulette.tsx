// 나비의 룰렛: 오락실 게임기 안의 돌림판. 조건에 맞는 곳에서 여덟 곳을 담아 돌림
import { useEffect, useMemo, useRef, useState } from "react";
import type { TripFull } from "../data/repo";
import { childLayerUrl, childrenOf, cityOf, getRegion, placePath, shortSido } from "../geo/regions";
import { distM } from "../lib/here";
import { go } from "../lib/router";
import { firstVisits } from "../lib/stats";
import { usePrefs } from "../lib/store";
import { callName } from "../lib/course";
import { useShape } from "../ui/RegionShape";
import { PageBar } from "../ui/bits";
import { CatSay } from "./Hud";
import "./game.css";

const NEAR = 80_000; // "가까운 곳"의 직선거리
const SPIN = 3800; // 도는 시간 (game.css .arc-wheel과 같게)
const rest = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** 무작위 여덟 곳. 고를 곳이 적으면 같은 곳을 똑같이 여러 칸에 넣어 확률이 같음 */
export function deal(pool: string[]): string[] {
  const left = [...pool], one: string[] = [];
  while (left.length && one.length < 8) one.push(...left.splice(Math.floor(Math.random() * left.length), 1));
  const out = [...one];
  while (one.length && out.length < 6) out.push(...one);
  return out;
}
const sidoName = (c: string) => shortSido(getRegion(c.slice(0, 5))?.name ?? "");

export default function Roulette({ trips }: { trips: TripFull[] }) {
  const home = usePrefs((s) => s.home);
  const [fresh, setFresh] = useState(true);
  const [close, setClose] = useState(false);
  const [state, setState] = useState<"idle" | "spin" | "done">("idle");
  const [hit, setHit] = useState<string | null>(null);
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
  const pool = useMemo(() => [...new Set(childrenOf("KR").flatMap((s) => childrenOf(s.code)).filter((r) => childLayerUrl(r.code)).map((r) => cityOf(r.code)))].filter((c) => {
    const [lng, lat] = getRegion(c)!.center;
    return !(fresh && been.has(c)) && !(close && base && distM(base, { lng, lat }) > NEAR);
  }), [fresh, close, been, base]);

  const [slots, setSlots] = useState(() => deal(pool));
  const [turn, setTurn] = useState(0); // 돌림판이 돌아간 각도
  // 조건을 바꾸면 새로 담음. 도는 중에 기록이 새로 와도 판은 그대로
  const key = pool.join(), last = useRef(key);
  useEffect(() => {
    if (last.current === key || state === "spin") return;
    last.current = key;
    setSlots(deal(pool)); setHit(null); setState("idle");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, state]);

  const spin = async () => {
    if (state === "spin" || !pool.length) return;
    const on = state === "done" ? deal(pool) : slots, at = Math.floor(Math.random() * on.length), step = 360 / on.length;
    setSlots(on); setHit(null); setState("spin");
    // 다섯 바퀴 넘게 돌고, 뽑힌 칸이 바늘 아래에 오게 (칸 가운데에서 조금씩 비껴 멈춤)
    setTurn((t) => Math.ceil(t / 360 + 5) * 360 - at * step + (Math.random() - 0.5) * step * 0.7);
    await rest(matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : SPIN);
    if (!alive.current) return;
    navigator.vibrate?.(20);
    setHit(on[at]); setState("done");
  };

  const r = hit ? getRegion(hit) : null, shape = useShape(hit);
  return (
    <main className="spin" aria-label="나비 룰렛">
      <PageBar title="나비 룰렛" />
      <div className="spin-opts">
        <button aria-pressed={fresh} disabled={state === "spin"} onClick={() => setFresh(!fresh)}>안 가 본 곳만</button>
        {base && <button aria-pressed={close} disabled={state === "spin"} onClick={() => setClose(!close)}>{home ? "집에서 가까운 곳" : "지난번 간 곳 근처"}</button>}
      </div>
      <Arcade slots={slots} turn={turn} hit={state === "done" ? hit : null} busy={state === "spin"} onSpin={() => void spin()} />
      <div className="spin-foot" aria-live={state === "spin" ? "off" : "polite"}>
        {r ? <div className="spin-hit">{shape && <svg viewBox="-12 -12 324 324" aria-hidden="true"><path d={shape} /></svg>}<h2><small>{sidoName(r.code)}</small>{r.name}</h2></div>
          : <CatSay who="nabi" say={state === "spin" ? "어디가 걸리려나…" : pool.length ? "돌려 봐. 고르는 건 내가 하지, 뭐." : "여긴 벌써 다 가 봤잖아. 다른 걸로 골라."} />}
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

const FILL = ["#fff", "var(--mist)", "#ffe3b3", "var(--land)"]; // 빨강·흰색을 번갈아 쓰면 욱일기처럼 보여서 쓰지 않음
const polar = (deg: number, r: number) => `${(r * Math.sin((deg * Math.PI) / 180)).toFixed(1)} ${(-r * Math.cos((deg * Math.PI) / 180)).toFixed(1)}`;

/** 게임기 그림. 손잡이와 빨간 단추도 눌리지만, 아래 '돌리기'와 같은 일이라 읽어 주지는 않음 */
function Arcade({ slots, turn, hit, busy, onSpin }: { slots: string[]; turn: number; hit: string | null; busy: boolean; onSpin: () => void }) {
  const n = slots.length || 8, step = 360 / n, pose = busy ? 1 : hit ? 2 : 0;
  return (
    <div className="arc" aria-hidden="true">
      <svg viewBox="0 0 360 516">
        <ellipse cx="180" cy="502" rx="150" ry="11" fill="#2b3a4a" opacity=".13" />
        <g stroke="#2b3a4a" strokeWidth="4" strokeLinejoin="round">
          <path d="M30 70Q30 8 88 8H272Q330 8 330 70V372L350 420V478Q350 500 328 500H32Q10 500 10 478V420L30 372Z" fill="var(--land)" />
          <path d="M30 70Q30 8 88 8H272Q330 8 330 70V80H30Z" fill="#fff6e3" />
          <rect x="44" y="92" width="272" height="268" rx="28" fill="#2b4650" />
          <path d="M30 372H330L350 420V432H10V420Z" fill="var(--foam)" />
        </g>
        <text className="arc-t" x="180" y="57" fontSize="32" fill="var(--deep)">어디 갈까?</text>
        {[54, 82, 278, 306].map((x, i) => <circle key={x} className={busy ? "arc-lamp" : undefined} style={{ animationDelay: `${(i % 2) * -0.25}s` }} cx={x} cy="46" r="6" fill={i % 2 ? "#ffd27a" : "#f0917e"} stroke="#2b3a4a" strokeWidth="2.5" />)}
        <g transform="translate(180 226)">
          <g className={`arc-wheel${busy ? " on" : ""}`} style={{ transform: `rotate(${turn}deg)` }}>
            {Array.from({ length: n }, (_, i) => {
              const c = slots[i], sido = c && sidoName(c), name = c ? callName(c).replace(`${sido} `, "") : "?";
              return (
                <g key={i}>
                  <path d={`M0 0L${polar((i - 0.5) * step, 122)}A122 122 0 0 1 ${polar((i + 0.5) * step, 122)}Z`} fill={c && c === hit ? "#ffb8a6" : FILL[i % 4]} stroke="#2b3a4a" strokeWidth="2.5" />
                  <g transform={`rotate(${i * step})`}>
                    <text className="arc-t" y="-90" fontSize="12">{sido}</text>
                    <text className="arc-t" y="-67" fontSize={[24, 24, 24, 18, 14][name.length] ?? 12}>{name}</text>
                  </g>
                </g>
              );
            })}
          </g>
          <circle r="122" fill="none" stroke="#2b3a4a" strokeWidth="5" />
          <circle r="30" fill="#fff" stroke="#2b3a4a" strokeWidth="4" />
          <clipPath id="arc-face"><circle r="28" /></clipPath>
          <image href="./art/nabif.webp" x="-29" y="-29" width="58" height="58" clipPath="url(#arc-face)" />
          <path d="M0 -110L-13 -136Q0 -143 13 -136Z" fill="#c94436" stroke="#2b3a4a" strokeWidth="4" strokeLinejoin="round" />
        </g>
        <g className="arc-push" onClick={onSpin} stroke="#2b3a4a" strokeWidth="4">
          <rect x="46" y="334" width="76" height="90" fill="transparent" stroke="none" />
          <ellipse cx="84" cy="406" rx="22" ry="8" fill="#fff" />
          <clipPath id="arc-slot"><path d="M40 320H130V407H40Z" /></clipPath>
          <g clipPath="url(#arc-slot)"><g className={`arc-lever${busy ? " on" : ""}`}><path d="M84 404V356" strokeWidth="9" /><circle cx="84" cy="350" r="15" fill="#c94436" /></g></g>
        </g>
        <g className="arc-push" onClick={onSpin} stroke="#2b3a4a" strokeWidth="4">
          <rect x="196" y="372" width="100" height="60" fill="transparent" stroke="none" />
          <ellipse cx="246" cy="407" rx="34" ry="13" fill="#8f2f25" />
          <ellipse className={`arc-btn${busy ? " on" : ""}`} cx="246" cy="400" rx="34" ry="13" fill="#c94436" />
        </g>
        <g fill="var(--deep)" opacity=".35"><ellipse cx="84" cy="474" rx="13" ry="10" /><circle cx="68" cy="460" r="5" /><circle cx="79" cy="453" r="5.5" /><circle cx="91" cy="453" r="5.5" /><circle cx="101" cy="460" r="5" /></g>
        {["n-sit", "n-pounce", "n-jump"].map((p, i) => <image key={p} href={`./art/pose/${p}.webp`} x="222" y="420" width="120" height="88" preserveAspectRatio="xMidYMax meet" opacity={i === pose ? 1 : 0} />)}
      </svg>
    </div>
  );
}
