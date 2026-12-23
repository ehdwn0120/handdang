// 새 땅을 칠한 순간: 그 지역 모양 위에 냥이가 깃발을 꽂고, 나비가 한마디
import { useEffect, useMemo, useRef, useState } from "react";
import type { TripFull } from "../data/repo";
import { getRegion, loadGeo, pathOf, placePath, shapeUrl, shortSido } from "../geo/regions";
import { allSgg, firstVisits, landPct, sggKey, sggName, sidoOfKey } from "../lib/stats";
import { useStamps } from "../lib/store";
import { topJosa } from "../lib/josa";
import "./game.css";

const SGG = /^KR-\d{5}$/;
const COLORS = ["var(--land)", "var(--primary)", "#fff", "#9fcbe6"];

export default function Conquered({ id, codes, trips }: { id: number; codes: string[]; trips: TripFull[] }) {
  const done = useStamps((s) => s.done);
  const ok = useRef<HTMLButtonElement>(null);
  const [shape, setShape] = useState<string | null>(null);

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
    // 통합시는 이름이 하나라 이번에 간 구의 모양을 보여 줌
    const at = codes[0] && (fresh.length ? placePath(codes[0]).find((x) => SGG.test(x)) : codes[0]);
    return { fresh: fresh.length, names, sido: sido && shortSido(getRegion(sido)?.name ?? ""), left, got, at: at ?? codes[0] };
  }, [codes, trips]);

  useEffect(() => {
    let off = false;
    const url = r.at && shapeUrl(r.at);
    if (url) void loadGeo(url).then((g) => {
      const f = g.features.find((x) => x.properties?.code === r.at);
      if (f && !off) setShape(outline(f.geometry));
    }).catch(() => {});
    return () => { off = true; };
  }, [r.at]);

  // 뒤로 가기·Esc로도 닫힘 (저장하면서 화면이 옮겨 가는 동안은 빼고)
  useEffect(() => {
    ok.current?.focus({ preventScroll: true });
    const close = () => done(id);
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    addEventListener("keydown", key);
    const t = setTimeout(() => addEventListener("popstate", close), 700);
    return () => { clearTimeout(t); removeEventListener("keydown", key); removeEventListener("popstate", close); };
  }, [id, done]);

  const abroad = !!codes[0] && pathOf(codes[0])[0] !== "KR";
  const name = r.names.length > 1 ? `${r.names[0]} 외 ${r.names.length - 1}곳` : r.names[0] ?? "새 땅";
  const say = r.left === 0 && r.sido ? `${r.sido} 완전 정복이라니… 제법인데?`
    : r.left != null && r.sido ? `${r.sido}${topJosa(r.sido)} 이제 ${r.left}곳 남았네. 또 갈 거지?`
    : abroad ? "바다까지 건넜어? 간식은 사 왔지?" : "여기는 우리 땅이니까 구석구석 봐야지.";

  return (
    <div className="cq" role="dialog" aria-modal="true" aria-label={`${name} 정복`}>
      <div className="cq-rays" aria-hidden="true" />
      <div className="cq-confetti" aria-hidden="true">
        {Array.from({ length: 28 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, background: COLORS[i % 4], animationDelay: `${(i % 9) * 0.13}s`, animationDuration: `${2.2 + (i % 5) * 0.35}s` }} />)}
      </div>
      <div className="cq-head">
        <p>{r.fresh || abroad ? "새 땅을 찾았어요!" : "한 칸 더 칠했어요!"}</p>
        <h2>{name}{name.length > 8 ? <br /> : " "}정복!</h2>
      </div>
      <div className="cq-stage">
        {shape && <svg viewBox="-14 -14 328 336" aria-hidden="true"><path className="s" d={shape} transform="translate(0 12)" /><path className="t" d={shape} /></svg>}
        <img src="./art/nyang.webp" alt="깃발을 꽂은 냥이" />
      </div>
      <div className="cq-foot">
        <div className="cq-say"><img src="./art/nabif.webp" alt="나비" width={54} height={54} /><p>{say}</p></div>
        {!abroad && (
          <div className="cq-pct card">
            <span><b>우리 땅 {landPct(r.got)}%</b>{r.fresh > 0 && <em>+{r.fresh}곳</em>}</span>
            <span className="gauge"><i style={{ width: `max(14px, ${landPct(r.got)}%)` }} /></span>
          </div>
        )}
        <button ref={ok} className="btn btn-primary" onClick={() => done(id)}>좋아요!</button>
      </div>
    </div>
  );
}

/** 지역 경계 → 300×300 안에 꽉 차는 SVG 선 (아주 작은 섬은 뺌) */
function outline(g: GeoJSON.Geometry): string {
  const rings = g.type === "Polygon" ? [g.coordinates[0]] : g.type === "MultiPolygon" ? g.coordinates.map((p) => p[0]) : [];
  const size = (r: number[][]) => { const x = r.map((p) => p[0]), y = r.map((p) => p[1]); return (Math.max(...x) - Math.min(...x)) * (Math.max(...y) - Math.min(...y)); };
  const big = Math.max(...rings.map(size));
  const use = rings.filter((r) => size(r) > big * 0.05);
  const pts = use.flat();
  const lat = pts.reduce((a, p) => a + p[1], 0) / pts.length, k = Math.cos((lat * Math.PI) / 180);
  const x0 = Math.min(...pts.map((p) => p[0] * k)), x1 = Math.max(...pts.map((p) => p[0] * k));
  const y0 = Math.min(...pts.map((p) => p[1])), y1 = Math.max(...pts.map((p) => p[1]));
  const s = 300 / Math.max(x1 - x0, y1 - y0), ox = (300 - (x1 - x0) * s) / 2, oy = (300 - (y1 - y0) * s) / 2;
  return use.map((r) => "M" + r.map((p) => `${((p[0] * k - x0) * s + ox).toFixed(1)} ${((y1 - p[1]) * s + oy).toFixed(1)}`).join("L") + "Z").join("");
}
