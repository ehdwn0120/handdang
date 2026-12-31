// 지역 모양 그림: 정복 화면, 사진 없는 기록의 썸네일
import { useEffect, useState } from "react";
import type { TripFull } from "../data/repo";
import { isPref, loadGeo, partsOf, placePath, shapeUrl } from "../geo/regions";

const SGG = /^KR-\d{5}$/;

/** 300×300 안에 꽉 차는 지역 모양. 못 불러오면 null */
export function useShape(code: string | null | undefined): string | null {
  const [shape, setShape] = useState<string | null>(null);
  useEffect(() => {
    let off = false;
    setShape(null);
    const url = code && shapeUrl(code);
    if (url) void loadGeo(url).then((g) => {
      const own = [code, ...partsOf(code)], fs = g.features.filter((x) => own.includes(x.properties?.code)); // 구로 나뉜 시는 구들을 함께
      if (fs.length && !off) setShape(outline(fs.length > 1 ? { type: "GeometryCollection", geometries: fs.map((f) => f.geometry) } : fs[0].geometry));
    }).catch(() => {});
    return () => { off = true; };
  }, [code]);
  return shape;
}

/** 사진 없는 기록: 다녀온 지역 모양에 깃발. 계획은 연한 살구색 */
export function LandThumb({ trip }: { trip: TripFull }) {
  const at = trip.places[0]?.regionCode;
  const shape = useShape(at && (placePath(at).find((x) => SGG.test(x) || isPref(x)) ?? at));
  return (
    <div className={`land-thumb${trip.status === "draft" ? " plan" : ""}`} aria-hidden="true">
      {shape && (
        <svg viewBox="-24 -60 348 384">
          <path d={shape} />
          {trip.status !== "draft" && <g className="flag"><path d="M150 -44V150" /><path d="M156 -40h104l-26 38 26 38H156z" /></g>}
        </svg>
      )}
    </div>
  );
}

/** 지역 경계 → 300×300 안에 꽉 차는 SVG 선 (아주 작은 섬은 뺌) */
export function outline(g: GeoJSON.Geometry): string {
  const rings = (g.type === "GeometryCollection" ? g.geometries : [g]).flatMap((x) => (x.type === "Polygon" ? [x.coordinates[0]] : x.type === "MultiPolygon" ? x.coordinates.map((p) => p[0]) : []));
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
