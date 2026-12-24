// 아이와 · 부모님과 · 비 오는 날. 카카오 분류나 이름에 분명히 드러난 것만 고르고, 모르는 것은 권하지 않음
import { create } from "zustand";
import type { Rec } from "../features/Recommend";
import { samePlace, searchKakao, type PoiHit } from "./poi";

export type Mode = "kid" | "elder" | "rain";
export const MODES: Record<Mode, { name: string; why: string; ask: string[]; ok: RegExp }> = {
  kid: { name: "아이와", why: "아이와", ask: ["동물원", "과학관", "체험", "테마파크", "아쿠아리움"], ok: /어린이|동물원|목장|아쿠아리움|수족관|과학관|과학공원|체험|테마파크|놀이공원|워터파크/ },
  elder: { name: "부모님과", why: "부모님과", ask: ["온천", "수목원", "사찰", "고궁", "한옥마을"], ok: /온천|수목원|식물원|정원|사찰|고궁|한옥마을|향교|서원/ },
  rain: { name: "비 오는 날", why: "실내", ask: ["박물관", "미술관", "과학관", "아쿠아리움", "온천"], ok: /박물관|미술관|과학관|전시관|기념관|아쿠아리움|수족관|온천|찜질방/ },
};
export const useMode = create<{ mode: Mode | null; set: (m: Mode | null) => void }>((set) => ({ mode: null, set: (mode) => set({ mode }) }));

const NOT = /음식|식당|카페|숙박|펜션|호텔|리조트|학원|주차|부동산|병원|가구|매표|화장실|쇼핑|협회|사무|기업|문구|판매|정류장|체험학습|키즈풀/;
/** 이 조건에 맞는 근거 낱말. 분명하지 않으면 null */
export function fits(mode: Mode, h: PoiHit): string | null {
  const c = h.poi.category;
  if (NOT.test(c)) return null;
  // 분류가 있으면 분류만 봄 ('온천교회' 같은 이름에 속지 않게). 관광공사는 분류를 주지 않아 이름으로
  return (c || h.name.replace(/\(.*?\)/g, "")).match(MODES[mode].ok)?.[0] ?? null;
}

/** 이 동네에서 조건이 분명한 곳들. 관광공사(사진 있음)가 먼저 */
export async function fitSpots(mode: Mode, at: { lat: number; lng: number }, radius: number, spots: Rec[]): Promise<Rec[]> {
  const found = await Promise.all(MODES[mode].ask.map((q) => searchKakao(q, at, radius, true).catch(() => [])));
  const out: Rec[] = [];
  const add = (x: Rec) => { const w = fits(mode, x.hit); if (w && !out.some((y) => samePlace(y.hit, x.hit))) out.push({ ...x, why: `${MODES[mode].why} · ${w}` }); };
  spots.forEach(add);
  for (let i = 0; i < 5; i++) for (const xs of found) if (xs[i]) add({ hit: xs[i] }); // 종류가 골고루 섞이게
  return out.slice(0, 15);
}
