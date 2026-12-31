// 좌표 → 가장 깊은 지역 코드 (point-in-polygon)
//  한국: 시도 → 시군구 → 행정동 순서로 필요한 파일만 불러와 판별
//  해외: 나라 → 1차 행정구역 (일본 현, 미국 주 …)
import booleanPointInPolygon from "@turf/boolean-point-in-polygon";
import type { Feature, FeatureCollection, Polygon, MultiPolygon } from "geojson";
import { childLayerUrl, getRegion, loadGeo, WORLD_URL } from "./regions";

function hit(fc: FeatureCollection, lng: number, lat: number): string | null {
  for (const f of fc.features) {
    if (booleanPointInPolygon([lng, lat], f as Feature<Polygon | MultiPolygon>)) return f.properties!.code;
  }
  // 경계를 단순화해서 해안·경계선 바로 위 점은 빠질 수 있음 → 가장 가까운 지역(라벨점 기준)
  let best: string | null = null, bd = Infinity;
  const near: Feature[] = [];
  for (const f of fc.features) {
    const r = getRegion(f.properties!.code);
    if (!r) continue;
    const [w, s, e, n] = r.bbox;
    const dx = lng < w ? w - lng : lng > e ? lng - e : 0;
    const dy = lat < s ? s - lat : lat > n ? lat - n : 0;
    const d = dx * dx + dy * dy;
    if (d < bd) { bd = d; best = f.properties!.code; }
    if (d < 0.05 * 0.05) near.push(f as Feature);
  }
  // 범위가 겹치는 곳이 여럿이면(항구, 작은 섬) 땅이 가장 가까운 쪽
  if (near.length > 1) {
    const gap = (f: Feature) => { let m = Infinity; const walk = (x: any): void => { if (typeof x[0] === "number") m = Math.min(m, (x[0] - lng) ** 2 + (x[1] - lat) ** 2); else x.forEach(walk); }; walk((f.geometry as Polygon).coordinates); return m; };
    return near.map((f) => [gap(f), f.properties!.code] as const).sort((a, b) => a[0] - b[0])[0][1];
  }
  return bd < 0.05 * 0.05 ? best : null;
}

/** 일본 현 안의 어느 시·구인지. 모르면 현 그대로 */
export async function cityIn(code: string, lng: number, lat: number): Promise<string> {
  const url = childLayerUrl(code), next = url && hit(await loadGeo(url), lng, lat);
  return next ? cityIn(next, lng, lat) : code;
}

/** country를 모르면(사진 GPS 등) 세계 경계에서 먼저 나라를 찾음 */
export async function locate(lng: number, lat: number, country: string | null): Promise<string | null> {
  if (lat > 37.2 && lat < 37.3 && lng > 131.8 && lng < 131.95) return "KR-4794025000"; // 독도 (울릉읍). 단순화한 경계에 없음
  if (!country) country = hit(await loadGeo(WORLD_URL), lng, lat);
  if (!country) return null;
  if (!getRegion(country)) return null;
  // 제주 본섬에서 떨어진 섬은 단순화한 경계에 없음
  if (country === "KR" && lng > 126 && lng < 127) {
    if (lat > 33.85 && lat < 34) return "KR-5011032000"; // 추자도
    if (lat < 33.19) return "KR-5013025000"; // 마라도·가파도 (대정읍)
  }
  let code = country;
  for (;;) {
    const url = childLayerUrl(code);
    if (!url) return code;
    const next = hit(await loadGeo(url), lng, lat);
    if (!next && code === "KR") { const far = hit(await loadGeo(WORLD_URL), lng, lat); return far && far !== "KR" ? locate(lng, lat, far) : code; } // 후쿠오카·쓰시마는 우리나라 가까이
    if (!next) return code;
    code = next;
  }
}
