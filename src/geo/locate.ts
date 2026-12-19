// 좌표 → 가장 깊은 지역 코드 (point-in-polygon)
//  한국: 시도 → 시군구 → 행정동 순서로 필요한 파일만 불러와 판별
//  해외: 지금은 나라 단위 (1차 행정구역은 4단계)
import booleanPointInPolygon from "@turf/boolean-point-in-polygon";
import type { Feature, FeatureCollection, Polygon, MultiPolygon } from "geojson";
import { childLayerUrl, getRegion, loadGeo, WORLD_URL } from "./regions";

function hit(fc: FeatureCollection, lng: number, lat: number): string | null {
  for (const f of fc.features) {
    if (booleanPointInPolygon([lng, lat], f as Feature<Polygon | MultiPolygon>)) return f.properties!.code;
  }
  // 경계를 단순화해서 해안·경계선 바로 위 점은 빠질 수 있음 → 가장 가까운 지역(라벨점 기준)
  let best: string | null = null, bd = Infinity;
  for (const f of fc.features) {
    const r = getRegion(f.properties!.code);
    if (!r) continue;
    const [w, s, e, n] = r.bbox;
    const dx = lng < w ? w - lng : lng > e ? lng - e : 0;
    const dy = lat < s ? s - lat : lat > n ? lat - n : 0;
    const d = dx * dx + dy * dy;
    if (d < bd) { bd = d; best = f.properties!.code; }
  }
  return bd < 0.05 * 0.05 ? best : null;
}

/** country를 모르면(사진 GPS 등) 세계 경계에서 먼저 나라를 찾음 */
export async function locate(lng: number, lat: number, country: string | null): Promise<string | null> {
  if (!country) country = hit(await loadGeo(WORLD_URL), lng, lat);
  if (!country) return null;
  if (country !== "KR") return getRegion(country) ? country : null;
  let code = "KR";
  for (;;) {
    const url = childLayerUrl(code);
    if (!url) return code;
    const next = hit(await loadGeo(url), lng, lat);
    if (!next) return code;
    code = next;
  }
}
