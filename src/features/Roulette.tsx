// 나비의 룰렛: 오락실 게임기 안의 돌림판. 조건에 맞는 곳에서 여덟 곳을 담아 돌림
import { useEffect, useMemo, useRef, useState } from "react";
import type { TripFull } from "../data/repo";
import { landOf, LANDS, shortPref, spinOf, zoneOf } from "../geo/lands";
import { childLayerUrl, childrenOf, cityOf, getRegion, placePath, shortSido, sidos } from "../geo/regions";
import { distM } from "../lib/here";
import { back, currentRoute, go, usePop } from "../lib/router";
import { firstVisits } from "../lib/stats";
import { usePrefs } from "../lib/store";
import { callName } from "../lib/course";
import { useShape } from "../ui/RegionShape";
import { PageBar } from "../ui/bits";
import { Pane, Seg } from "../ui/Pane";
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
/** 고베 → 효고. 가고시마처럼 현과 도시 이름이 같으면 지방 이름 */
const farName = (c: string) => { const [code, city] = c.split("/"), pref = shortPref(getRegion(code)?.name ?? ""); return pref === city ? zoneOf(code)!.name : pref; };
// 칸 하나 = 지역 코드. 해외는 도시까지 "JP-28/고베"
const codeOf = (c: string) => c.split("/")[0];
/** 돌릴 곳의 묶음: 우리나라는 시·도, 해외는 지방 */
const areasOf = (land: string): { code: string; name: string; all: string[] }[] => {
  const far = LANDS[land];
  if (far) return far.zones.map((z) => ({ code: z.code, name: z.name, all: spinOf(far).filter((c) => z.prefs.includes(codeOf(c))) })).filter((a) => a.all.length);
  return sidos().map((s) => ({ code: s.code, name: shortSido(s.name), all: [...new Set(childrenOf(s.code).filter((r) => childLayerUrl(r.code)).map((r) => cityOf(r.code)))] }));
};
const placeName = (c: string) => c.split("/")[1] ?? getRegion(c)!.name;
const flip = (s: Set<string>, c: string) => { const n = new Set(s); if (!n.delete(c)) n.add(c); return n; };
const sidoName = (c: string) => (landOf(c) ? farName(c) : shortSido(getRegion(c.slice(0, 5))?.name ?? ""));

export default function Roulette({ trips }: { trips: TripFull[] }) {
  const home = usePrefs((s) => s.home);
  const [land, setLand] = useState(() => landOf(currentRoute().region)?.code ?? "KR"), far = LANDS[land];
  const [fresh, setFresh] = useState(true);
  const [close, setClose] = useState(false);
  const [areas, setAreas] = useState(new Set<string>()); // 고른 지역. 비었으면 전국
  const [picks, setPicks] = useState(new Set<string>()); // 그 안에서 콕 집은 곳
  const choose = usePop("spin:pick");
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
  const every = useMemo(() => areasOf(land), [land]), chosen = every.filter((a) => areas.has(a.code));
  const exact = chosen.length > 0 && chosen.every((a) => a.all.some((c) => picks.has(c))); // 모두 직접 집었으면 다른 조건은 안 봄
  const pool = useMemo(() => every.filter((a) => !areas.size || areas.has(a.code)).flatMap((a) => {
    const mine = a.all.filter((c) => picks.has(c));
    return mine.length ? mine : a.all.filter((c) => {
      const [lng, lat] = getRegion(codeOf(c))!.center;
      return !(fresh && been.has(codeOf(c))) && !(!far && close && base && distM(base, { lng, lat }) > NEAR);
    });
  }), [every, areas, picks, far, fresh, close, been, base]);
  const few = areas.size > 0 && pool.length === 1;
  const mine = pool.filter((c) => picks.has(c)), where = exact ? `${placeName(mine[0])}${mine.length > 1 ? ` 외 ${mine.length - 1}곳` : ""}` : chosen.length > 2 ? `${chosen[0].name} 외 ${chosen.length - 1}곳` : chosen.map((a) => a.name).join(" · ");
  const pickArea = (a: (typeof every)[number]) => { setAreas(flip(areas, a.code)); setPicks(new Set([...picks].filter((c) => !a.all.includes(c)))); };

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
    if (state === "spin" || !pool.length || few) return;
    const on = state === "done" ? deal(pool) : slots, at = Math.floor(Math.random() * on.length), step = 360 / on.length;
    setSlots(on); setHit(null); setState("spin");
    // 다섯 바퀴 넘게 돌고, 뽑힌 칸이 바늘 아래에 오게 (칸 가운데에서 조금씩 비껴 멈춤)
    setTurn((t) => Math.ceil(t / 360 + 5) * 360 - at * step + (Math.random() - 0.5) * step * 0.7);
    await rest(matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : SPIN);
    if (!alive.current) return;
    navigator.vibrate?.(20);
    setHit(on[at]); setState("done");
  };

  const r = hit ? getRegion(codeOf(hit)) : null, shape = useShape(hit && codeOf(hit));
  return (
    <main className="spin" aria-label="나비 룰렛">
      <PageBar title="나비 룰렛" />
      <Seg value={land} onPick={(v) => { if (state !== "spin") { setLand(v); setAreas(new Set()); setPicks(new Set()); } }} items={[["KR", "한국"], ...Object.values(LANDS).map((l): [string, string] => [l.code, l.name])]} />
      <div className="spin-opts">
        <button aria-pressed={areas.size > 0} aria-haspopup="dialog" disabled={state === "spin"} onClick={choose.open}>{where || "돌릴 곳 고르기"}</button>
        {!exact && <button aria-pressed={fresh} disabled={state === "spin"} onClick={() => setFresh(!fresh)}>안 가 본 곳만</button>}
        {base && !far && !exact && <button aria-pressed={close} disabled={state === "spin"} onClick={() => setClose(!close)}>{home ? "집 근처만" : "지난번 근처만"}</button>}
      </div>
      <Arcade slots={slots} turn={turn} hit={state === "done" ? hit : null} busy={state === "spin"} off={!pool.length || few} onSpin={() => void spin()} />
      <div className="spin-foot" aria-live={state === "spin" ? "off" : "polite"}>
        {r ? (
          <div className="spin-hit">
            {shape && <svg viewBox="-12 -12 324 324" aria-hidden="true"><path d={shape} /></svg>}
            <h2><small>{sidoName(hit!)}</small>{hit!.split("/")[1] ?? r.name}</h2>
            <button className="btn btn-primary" onClick={() => go({ region: r.code, pop: null, rec: true }, { replace: true })}>여기 볼래!</button>
          </div>
        ) : <CatSay who="nabi" say={state === "spin" ? "어디가 걸리려나…" : few ? "한 곳으로 뭘 돌려. 하나 더 골라." : pool.length ? "어디 갈지는 운에 맡겨 봐." : close && !far ? "가까운 데는 없네. 다른 걸로 골라." : "여긴 벌써 다 가 봤잖아. 다른 걸로 골라."} />}
      </div>
      {choose.on && (
        <Pane title="돌릴 곳 고르기">
          <div className="gu-pick">{every.map((a) => <button key={a.code} aria-pressed={areas.has(a.code)} onClick={() => pickArea(a)}>{a.name}</button>)}</div>
          {chosen.map((a) => (
            <section key={a.code} className="spin-area" aria-label={a.name}>
              <h3>{a.name}<small>{a.all.some((c) => picks.has(c)) ? "고른 곳만 돌려요" : "몇 곳만 원하면 눌러 주세요"}</small></h3>
              <div className="gu-pick">{a.all.map((c) => <button key={c} aria-pressed={picks.has(c)} onClick={() => setPicks(flip(picks, c))}>{placeName(c)}</button>)}</div>
            </section>
          ))}
          <button className="btn btn-primary team-go spin-ok" disabled={!pool.length || few} onClick={back}>
            {few ? "한 곳 더 골라 주세요" : pool.length ? `${areas.size ? "" : far ? `${far.name} 전체 ` : "전국 "}${pool.length}곳으로 정하기` : close && !far ? "가까운 곳이 없어요" : "다 가 본 곳이에요"}
          </button>
        </Pane>
      )}
    </main>
  );
}

const FILL = ["#fff", "var(--mist)", "#ffe3b3", "var(--land)"]; // 빨강·흰색을 번갈아 쓰면 욱일기처럼 보여서 쓰지 않음
const polar = (deg: number, r: number) => `${(r * Math.sin((deg * Math.PI) / 180)).toFixed(1)} ${(-r * Math.cos((deg * Math.PI) / 180)).toFixed(1)}`;

/** 게임기. 가운데 큰 단추가 돌리기 버튼이고, 손잡이를 당겨도 돌아감 */
function Arcade({ slots, turn, hit, busy, off, onSpin }: { slots: string[]; turn: number; hit: string | null; busy: boolean; off: boolean; onSpin: () => void }) {
  const n = slots.length || 8, step = 360 / n, pose = busy ? 1 : hit ? 2 : 0, label = hit ? "한 번 더" : "돌리기";
  return (
    <div className="arc">
      <svg viewBox="0 0 360 556">
        <g aria-hidden="true">
        <ellipse cx="180" cy="542" rx="150" ry="11" fill="#2b3a4a" opacity=".13" />
        <g stroke="#2b3a4a" strokeWidth="4" strokeLinejoin="round">
          <path d="M30 70Q30 8 88 8H272Q330 8 330 70V372L350 460V518Q350 540 328 540H32Q10 540 10 518V460L30 372Z" fill="var(--land)" />
          <path d="M30 70Q30 8 88 8H272Q330 8 330 70V80H30Z" fill="#fff6e3" />
          <rect x="44" y="92" width="272" height="268" rx="28" fill="#2b4650" />
          <path d="M30 372H330L350 460V472H10V460Z" fill="var(--foam)" />
        </g>
        <text className="arc-t" x="180" y="57" fontSize="32" fill="var(--deep)">어디 갈까?</text>
        {[54, 82, 278, 306].map((x, i) => <circle key={x} className={busy ? "arc-lamp" : undefined} style={{ animationDelay: `${(i % 2) * -0.25}s` }} cx={x} cy="46" r="6" fill={i % 2 ? "#ffd27a" : "#f0917e"} stroke="#2b3a4a" strokeWidth="2.5" />)}
        <g transform="translate(180 226)">
          <g className={`arc-wheel${busy ? " on" : ""}`} style={{ transform: `rotate(${turn}deg)` }}>
            {Array.from({ length: n }, (_, i) => {
              const c = slots[i], sido = c && sidoName(c), name = c ? c.split("/")[1] ?? callName(c).replace(`${sido} `, "") : "?";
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
          <rect x="34" y="338" width="68" height="110" fill="transparent" stroke="none" />
          <ellipse cx="68" cy="430" rx="22" ry="8" fill="#fff" />
          <clipPath id="arc-slot"><path d="M20 320H116V431H20Z" /></clipPath>
          <g clipPath="url(#arc-slot)"><g className={`arc-lever${busy ? " on" : ""}`}><path d="M68 428V372" strokeWidth="9" /><circle cx="68" cy="366" r="16" fill="#ffd27a" /></g></g>
        </g>
        <g fill="var(--deep)" opacity=".35"><ellipse cx="84" cy="514" rx="13" ry="10" /><circle cx="68" cy="500" r="5" /><circle cx="79" cy="493" r="5.5" /><circle cx="91" cy="493" r="5.5" /><circle cx="101" cy="500" r="5" /></g>
        {["n-sit", "n-pounce", "n-jump"].map((p, i) => <image key={p} href={`./art/pose/${p}.webp`} x="236" y="462" width="116" height="86" preserveAspectRatio="xMidYMax meet" opacity={i === pose ? 1 : 0} />)}
        </g>
        <g className={`arc-go${busy ? " on" : off ? " off" : ""}`} role="button" tabIndex={0} aria-label={label} aria-disabled={busy || off} onClick={onSpin}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSpin(); } }} stroke="#2b3a4a" strokeWidth="4">
          <rect x="106" y="376" width="204" height="94" fill="transparent" stroke="none" />
          <ellipse className="arc-rim" cx="208" cy="434" rx="92" ry="31" fill="#fff6e3" />
          <clipPath id="arc-hole"><path d="M100 340H320V430H288A80 26 0 0 1 128 430H100Z" /></clipPath>
          <g clipPath="url(#arc-hole)"><g className="arc-cap">
            <path d="M128 406V432A80 26 0 0 0 288 432V406Z" fill="#8f2f25" />
            <ellipse cx="208" cy="406" rx="80" ry="26" fill="#c94436" />
            <path d="M146 400Q160 387 190 385" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity=".55" />
            <g fill="#fff" stroke="none" transform="translate(208 408) scale(1 .72)"><ellipse cy="9" rx="17" ry="13" /><circle cx="-20" cy="-7" r="6.5" /><circle cx="-7.5" cy="-16" r="7" /><circle cx="7.5" cy="-16" r="7" /><circle cx="20" cy="-7" r="6.5" /></g>
          </g></g>
          <path d="M128 430A80 26 0 0 0 288 430" fill="none" />
        </g>
        {!busy && !off && (
          <g transform="translate(290 376) rotate(8)" aria-hidden="true" pointerEvents="none"><g className={`arc-tag${hit ? "" : " hop"}`} fill="#ffd27a" stroke="#2b3a4a" strokeWidth="4" strokeLinejoin="round">
            <path d="M-6 12L-22 28L8 14Z" /><rect x="-44" y="-18" width="88" height="34" rx="17" /><path d="M-8 14.5L6 14.5" stroke="#ffd27a" strokeWidth="5" />
            <text className="arc-t" y="7" fontSize={hit ? 19 : 22} stroke="none">{hit ? "한 번 더!" : "click!"}</text>
          </g></g>
        )}
      </svg>
    </div>
  );
}
