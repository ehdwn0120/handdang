// 새 땅을 칠한 순간: 손가락으로 문질러 칠하면 냥이가 깃발을 꽂고, 나비가 한마디
import { useModal } from "../ui/Pane";
import { useEffect, useMemo, useRef, useState } from "react";
import type { TripFull } from "../data/repo";
import { isWhole, getRegion, pathOf, placePath, shortSido } from "../geo/regions";
import { allSgg, firstVisits, landPct, sggKey, sggName, sidoOfKey } from "../lib/stats";
import { chainOf, kindOf, quests, titles, useAdj } from "../lib/play";
import { useStamps } from "../lib/store";
import { topJosa } from "../lib/josa";
import { StampArt } from "../ui/StampArt";
import { useShape } from "../ui/RegionShape";
import Paint from "./Paint";
import "./game.css";

const SGG = /^KR-\d{5}$/;
const COLORS = ["var(--land)", "var(--primary)", "#fff", "#9fcbe6"];

let recent: number[] = []; // 방금 칠한 시각들

export default function Conquered({ id, codes, trips }: { id: number; codes: string[]; trips: TripFull[] }) {
  const done = useStamps((s) => s.done);
  const ok = useRef<HTMLButtonElement>(null);

  const r = useMemo(() => {
    const fv = firstVisits(trips);
    // 이번 기록으로 처음 칠해진 시군구 = 다녀온 기록이 딱 하나뿐인 곳
    const keys = [...new Set(codes.flatMap((c) => placePath(c).filter((x) => SGG.test(x))).map(sggKey))];
    const count = (k: string) => trips.filter((t) => t.status === "confirmed" && t.places.some((p) => p.regionPath.some((x) => SGG.test(x) && sggKey(x) === k))).length;
    const fresh = keys.filter((k) => count(k) <= 1);
    const names = fresh.length ? fresh.map(sggName) : codes.map((c) => getRegion(c)?.name ?? "").filter(Boolean);
    const sido = fresh.length ? sidoOfKey(fresh[0]) : null;
    const set = sido ? allSgg().get(sido) : null;
    const left = set ? [...set].filter((k) => !fv.has(k) && !fresh.includes(k)).length : null;
    const got = new Set([...fv.keys(), ...fresh]).size;
    const at = isWhole(fresh[0]) ? fresh[0] : codes[0] && (fresh.length ? placePath(codes[0]).find((x) => SGG.test(x)) : codes[0]);
    return { fresh: fresh.length, names, sido: sido && shortSido(getRegion(sido)?.name ?? ""), left, got, at: at ?? codes[0], key: fresh[0] };
  }, [codes, trips]);

  const shape = useShape(r.at);

  // 문질러 칠하기 → 정복. 옛 기록을 줄줄이 넣는 중이면(10분에 세 번) 칠하기는 건너뜀
  const [phase, setPhase] = useState<"paint" | "win">(() => {
    recent = recent.filter((t) => Date.now() - t < 6e5);
    const abroad = !!codes[0] && pathOf(codes[0])[0] !== "KR";
    return recent.length >= 3 || !(r.fresh || abroad) ? "win" : "paint"; // 처음 칠하는 땅만
  });
  const win = () => { recent.push(Date.now()); setPhase("win"); };
  const late = useRef(false);
  late.current = !shape;
  useEffect(() => {
    const t = setTimeout(() => { if (late.current) setPhase("win"); }, 2500); // 모양을 못 받으면 바로 정복
    return () => clearTimeout(t);
  }, []);

  // 이번 기록으로 이어진 땅과 새로 받은 도장
  const adj = useAdj();
  const plus = useMemo(() => {
    if (phase === "paint" || !adj) return null;
    const last = trips.reduce<TripFull | null>((a, t) => (!a || t.updatedAt > a.updatedAt ? t : a), null);
    const was = quests(trips.filter((t) => t !== last)), is = quests(trips);
    const old = new Set(was.done.map((q) => q.id)), had = new Set(titles(was.best, was.done).filter((t) => t.got >= t.need).map((t) => t.id));
    const chain = r.key ? chainOf(new Set(firstVisits(trips).keys()), r.key).lands.length : 0;
    return { chain, title: titles(is.best, is.done).filter((t) => t.got >= t.need && !had.has(t.id)).at(-1), stamps: is.done.filter((q) => !old.has(q.id)) };
  }, [phase, adj, trips, r.key]);

  // 뒤로 가기·Esc로도 닫힘 (저장하면서 화면이 옮겨 가는 동안은 빼고)
  useEffect(() => {
    const close = () => done(id);
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    addEventListener("keydown", key);
    const t = setTimeout(() => addEventListener("popstate", close), 700);
    return () => { clearTimeout(t); removeEventListener("keydown", key); removeEventListener("popstate", close); };
  }, [id, done]);

  useEffect(() => ok.current?.focus({ preventScroll: true }), [phase]);

  const abroad = !!codes[0] && pathOf(codes[0])[0] !== "KR";
  const name = r.names.length > 1 ? `${r.names[0]} 외 ${r.names.length - 1}곳` : r.names[0] ?? "새 땅";
  // 정복할 때마다 다른 동작으로
  const pose = abroad ? "pose/plane" : ["nyang", "nabi", "pose/roll-c", "pose/pair"][id % 4];
  const say = phase === "win" && plus?.title ? `새 칭호를 얻었네. 오늘부터 우리는 '${plus.title.name}'!`
    : r.left === 0 && r.sido ? `${r.sido} 완전 정복이라니… 제법인데?`
    : r.left != null && r.sido ? `${r.sido}${topJosa(r.sido)} 이제 ${r.left}곳 남았네. 또 갈 거지?`
    : abroad ? "바다까지 건넜어? 간식은 사 왔지?" : "여기는 우리 땅이니까 구석구석 봐야지.";

  const box = useModal<HTMLDivElement>(() => done(id));
  return (
    <div ref={box} className="cq" role="dialog" aria-modal="true" aria-label={`${name} 정복`}>
      <div className="cq-paws" aria-hidden="true" />
      {phase === "win" && <div className="cq-confetti" aria-hidden="true">
        {Array.from({ length: 28 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, background: COLORS[i % 4], animationDelay: `${(i % 9) * 0.13}s`, animationDuration: `${2.2 + (i % 5) * 0.35}s` }} />)}
      </div>}
      <div className="cq-head" key={phase}>
        <p>{r.fresh || abroad ? "새 땅을 찾았어요!" : "한 칸 더 칠했어요!"}</p>
        <h2>{name}{phase === "win" && <>{name.length > 8 ? <br /> : " "}정복!</>}</h2>
      </div>
      <div className="cq-stage">
        {phase === "paint" && shape && <Paint shape={shape} onDone={win} />}
        {phase === "win" && shape && <svg viewBox="-14 -14 328 336" aria-hidden="true"><path className="s" d={shape} transform="translate(0 12)" /><path className="t" d={shape} /></svg>}
        {phase === "win" && <img src={`./art/${pose}.webp`} alt="신난 고양이" />}
      </div>
      <div className="cq-foot">
        <div className="cq-say"><img src="./art/nabif.webp" alt="나비" width={54} height={54} /><p>{phase === "paint" ? "손가락으로 문질러서 칠해 봐. 꼼꼼하게!" : say}</p></div>
        {plus && (plus.chain > 1 || plus.stamps.length > 0) && (
          <div className="cq-plus">
            {plus.chain > 1 && <span>우리 땅 {plus.chain}곳 연결!</span>}
            {plus.stamps.slice(0, 2).map((q) => <span key={q.id} className="st"><i><StampArt kind={kindOf(q)} /></i>{q.title}</span>)}
            {plus.stamps.length > 2 && <span className="st">도장 {plus.stamps.length - 2}개 더!</span>}
          </div>
        )}
        {phase === "win" && !abroad && (
          <div className="cq-pct card">
            <span><b>우리 땅 {landPct(r.got)}%</b>{r.fresh > 0 && <em>+{r.fresh}곳</em>}</span>
            <span className="gauge"><i style={{ width: `max(14px, ${landPct(r.got)}%)` }} /></span>
          </div>
        )}
        {phase === "paint" ? <button ref={ok} className="btn cq-skip" onClick={win}>바로 칠하기</button> : <button ref={ok} className="btn btn-primary" onClick={() => done(id)}>좋아요!</button>}
      </div>
    </div>
  );
}
