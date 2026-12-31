import { useEffect, useState } from "react";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { getRegion, loadGeo, shapeUrl } from "../../geo/regions";

/** 여행 장소를 작은 SVG 지도로 (WebGL 지도를 하나 더 띄우지 않음 — iOS 메모리 절약) */
export default function MiniMap({ codes, pins, href, onOpen }: { codes: string[]; pins: { lng: number; lat: number; name: string }[]; href?: string; onOpen: () => void }) {
  const [shapes, setShapes] = useState<{ ctx: Feature[]; hit: Feature[] } | null>(null);

  useEffect(() => {
    let off = false;
    (async () => {
      const hit: Feature[] = [];
      const ctx: Feature[] = [];
      const seenCtx = new Set<string>();
      for (const code of codes) {
        const r = getRegion(code);
        if (!r) continue;
        const url = shapeUrl(code);
        if (!url) continue;
        const fc: FeatureCollection = await loadGeo(url);
        for (const f of fc.features) {
          if (f.properties!.code === code) hit.push(f);
          else if (!seenCtx.has(f.properties!.code)) { seenCtx.add(f.properties!.code); ctx.push(f); }
        }
      }
      if (!off) setShapes({ ctx, hit });
    })();
    return () => { off = true; };
  }, [codes.join(",")]);

  if (!shapes || !shapes.hit.length) return null;
  // 보여 줄 범위 = 장소들의 bbox를 넉넉히
  let [w, s, e, n] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const c of codes) {
    const b = getRegion(c)?.bbox;
    if (!b) continue;
    w = Math.min(w, b[0]); s = Math.min(s, b[1]); e = Math.max(e, b[2]); n = Math.max(n, b[3]);
  }
  const k = Math.cos(((s + n) / 2) * Math.PI / 180);
  const padX = (e - w) * 0.5 + 0.002, padY = (n - s) * 0.5 + 0.002;
  w -= padX; e += padX; s -= padY; n += padY;
  const W = 600, H = 220;
  const sx = W / ((e - w) * k), sy = H / (n - s);
  const sc = Math.min(sx, sy);
  const ox = (W - (e - w) * k * sc) / 2, oy = (H - (n - s) * sc) / 2;
  const proj = (x: number, y: number) => `${(ox + (x - w) * k * sc).toFixed(1)},${(oy + (n - y) * sc).toFixed(1)}`;
  const toPath = (g: Geometry) => {
    const polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
    return polys.map((rings) => rings.map((ring) => "M" + ring.map(([x, y]) => proj(x, y)).join("L") + "Z").join("")).join("");
  };

  const map = (
    <svg className="minimap" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      {shapes.ctx.map((f) => (
        <path key={f.properties!.code} d={toPath(f.geometry)} fill="var(--map-land)" stroke="var(--map-line)" strokeWidth="1" />
      ))}
      {shapes.hit.map((f) => (
        <path key={f.properties!.code} d={toPath(f.geometry)} fill="var(--v2)" stroke="var(--fact)" strokeWidth="2.5" />
      ))}
      {pins.map((p, i) => {
        const [x, y] = proj(p.lng, p.lat).split(",").map(Number);
        return (
          <g key={i} transform={`translate(${x} ${y})`}>
            <path d="M0 0 C-7 -10 -11 -14 -11 -20 A11 11 0 1 1 11 -20 C11 -14 7 -10 0 0Z" fill="var(--flag)" stroke="#fff" strokeWidth="2.5" />
            <circle cy="-20" r="4" fill="#fff" />
          </g>
        );
      })}
    </svg>
  );
  return href ? <a className="minimap-btn" aria-label="구글 지도로 보기" href={href} target="_blank" rel="noopener noreferrer">{map}</a>
    : <button className="minimap-btn" aria-label="지도 앱 골라서 보기" onClick={onOpen}>{map}</button>;
}
