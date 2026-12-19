// 지역 코드 체계
//  국가: ISO alpha-2 (KR, JP)   |  한국: KR-11(시도) / KR-11590(시군구) / KR-1159051000(행정동)
import type { FeatureCollection } from "geojson";

export type Region = {
  code: string;
  name: string;
  parent: string | null;
  level: number; // 0 국가, 1 시도/1차, 2 시군구, 3 읍면동
  bbox: [number, number, number, number];
  center: [number, number];
};

type Raw = { n: string; p: string | null; l: number; b: number[]; c: number[] };

const base = import.meta.env.BASE_URL;
let index: Record<string, Raw> | null = null;
export let geoVersion = "";
let indexPromise: Promise<void> | null = null;

export function loadIndex(): Promise<void> {
  indexPromise ??= fetch(`${base}geo/index.json`)
    .then((r) => r.json())
    .then((j) => { index = j.regions; geoVersion = j.version; });
  return indexPromise;
}

export function getRegion(code: string | null | undefined): Region | null {
  if (!code || !index) return null;
  const r = index[code];
  if (!r) return null;
  return { code, name: r.n, parent: r.p, level: r.l, bbox: r.b as Region["bbox"], center: r.c as Region["center"] };
}

/** 상위 → 자기 자신 순서의 코드 경로. 예: KR-11590 → [KR, KR-11, KR-11590] */
export function pathOf(code: string): string[] {
  const out: string[] = [];
  let cur: string | null = code;
  while (cur) {
    out.unshift(cur);
    cur = index?.[cur]?.p ?? null;
  }
  return out;
}

/** 하위 행정구역 파일이 있는지 (현재: 한국만 드릴다운, 해외 1차는 4단계) */
export function childLayerUrl(code: string): string | null {
  if (code === "KR") return `${base}geo/kr/sido.json`;
  if (/^KR-\d{2}$/.test(code)) return `${base}geo/kr/sgg/${code}.json`;
  if (/^KR-\d{5}$/.test(code)) return `${base}geo/kr/emd/${code}.json`;
  return null;
}

export const WORLD_URL = `${base}geo/world/admin0.json`;

const cache = new Map<string, Promise<FeatureCollection>>();
export function loadGeo(url: string): Promise<FeatureCollection> {
  if (!cache.has(url)) cache.set(url, fetch(url).then((r) => r.json()));
  return cache.get(url)!;
}

export function levelLabel(code: string): string {
  if (!code.startsWith("KR")) return code.includes("-") ? "1차 행정구역" : "나라";
  if (code === "KR") return "나라";
  const d = code.slice(3).length;
  return d === 2 ? "시·도" : d === 5 ? "시·군·구" : "읍·면·동";
}

/** 이름 검색 (로컬 인덱스). "대방동", "동작구", "일본" */
export function searchRegions(q: string, limit = 12): Region[] {
  if (!index) return [];
  const s = q.replace(/\s+/g, "");
  if (!s) return [];
  const hits: { r: Region; score: number }[] = [];
  for (const [code, r] of Object.entries(index)) {
    const name = r.n.replace(/\s+/g, "");
    const i = name.indexOf(s);
    if (i < 0) continue;
    const reg = getRegion(code)!;
    hits.push({ r: reg, score: (i === 0 ? 0 : 10) + (name.length - s.length) + (r.l === 0 ? -2 : 0) });
  }
  return hits.sort((a, b) => a.score - b.score).slice(0, limit).map((h) => h.r);
}

/** "서울특별시 동작구" 같은 상위 포함 짧은 설명 */
export function regionCaption(code: string): string {
  const p = pathOf(code).slice(0, -1).filter((c) => c !== "KR");
  return p.map((c) => getRegion(c)?.name).filter(Boolean).join(" ");
}
