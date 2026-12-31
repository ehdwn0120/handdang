// 지역 코드 체계
//  국가: ISO alpha-2 (KR, JP)   |  한국: KR-11(시도) / KR-11590(시군구) / KR-1159051000(행정동)
//  일본: JP-27(현) / JP-27209(시·구·정·촌, scripts/build-jpcity.mjs). 구로 나뉜 시는 "JP-27:오사카시"
import type { FeatureCollection } from "geojson";
import { callPref, isLand, isZone, landOf, LANDS, townsIn } from "./lands";

export type Region = {
  code: string;
  name: string;
  parent: string | null;
  level: number; // 0 국가, 1 시도/1차, 2 시군구, 3 읍면동
  bbox: [number, number, number, number];
  center: [number, number];
};

type Raw = { n: string; p: string | null; l: number; b: number[]; c: number[]; a?: 1 };

const base = import.meta.env.BASE_URL;
let index: Record<string, Raw> | null = null;
export let geoVersion = "";
let indexPromise: Promise<void> | null = null;

export function loadIndex(): Promise<void> {
  indexPromise ??= fetch(`${base}geo/index.json`)
    .then((r) => r.json())
    .then((j) => { index = j.regions; geoVersion = j.version; joinGus(); });
  return indexPromise;
}

// 구로 나뉜 시(수원·창원 …)는 자료에 구만 있어서 시 하나를 따로 만들어 둠. 코드는 "KR-41:수원시"
const whole: Record<string, Raw & { gus: string[] }> = {};
const cityOfGu: Record<string, string> = {};
function joinGus() {
  for (const [code, r] of Object.entries(index!)) {
    const n = /^(KR|JP)-\d{5}$/.test(code) && r.n.match(code.startsWith("JP") ? /^(\S+시) / : /^(.+시).+구$/)?.[1];
    if (!n) continue;
    const key = `${r.p}:${n}`, w = (whole[key] ??= { n, p: r.p, l: 2, b: [...r.b], c: [0, 0], gus: [] });
    w.gus.push(code);
    w.b = w.b.map((x, i) => (i < 2 ? Math.min : Math.max)(x, r.b[i]));
    w.c = [0, 1].map((i) => w.gus.reduce((s, g) => s + index![g].c[i], 0) / w.gus.length);
    cityOfGu[code] = key;
    r.n = `${n} ${r.n.slice(n.length).trim()}`; // 자료에는 "전주시완산구"로 붙어 있음
  }
  // 해외 지방도 같은 방법으로: 일본 → 간사이 → 오사카부
  for (const l of Object.values(LANDS)) for (const { code, name, at, prefs } of l.zones) {
    if (prefs.length < 2) continue;
    const b = prefs.map((p) => index![p].b);
    whole[code] = { n: name, p: l.code, l: 1, c: at, gus: prefs, b: [0, 1, 2, 3].map((i) => (i < 2 ? Math.min : Math.max)(...b.map((x) => x[i]))) };
    for (const p of prefs) cityOfGu[p] = code;
  }
}
/** 일본 현, 베트남 성인지. 현 안의 시·구는 아님 */
export const isPref = (code: string | null | undefined) => !!code && !!landOf(code) && /^..-\w{2}$/.test(code);
/** 일본 지역이 든 현: 오사카시 기타구 → 오사카부. 지방(JP:간사이)이나 일본 전체는 그대로 */
export const prefOf = (code: string) => (landOf(code) && code[2] === "-" ? code.slice(0, 5) : code);
/** 구면 그 구가 든 시, 아니면 그대로 */
export const cityOf = (code: string) => cityOfGu[code] ?? code;
/** 구로 나뉜 시면 구들, 아니면 자기 하나 */
export const partsOf = (code: string) => whole[code]?.gus ?? [code];
export const isWhole = (code: string | null | undefined) => !!code && code in whole;

export function getRegion(code: string | null | undefined): Region | null {
  if (!code || !index) return null;
  const r = index[code] ?? whole[code];
  if (!r) return null;
  return { code, name: r.n, parent: r.p, level: r.l, bbox: r.b as Region["bbox"], center: r.c as Region["center"] };
}

/** 바로 아래 지역들 */
export function childrenOf(code: string): Region[] {
  if (!index) return [];
  return Object.keys(index).filter((c) => index![c].p === code).map((c) => getRegion(c)!);
}

/** 상위 → 자기 자신 순서의 코드 경로. 예: KR-11590 → [KR, KR-11, KR-11590] */
export function pathOf(code: string): string[] {
  const out: string[] = [];
  let cur: string | null = code;
  while (cur) {
    out.unshift(cur);
    cur = (index?.[cur] ?? whole[cur])?.p ?? null;
  }
  return out;
}

/** 지도에서 들어가는 순서. 구는 시를 거침: 경기도 → 수원시 → 팔달구 (기록에는 pathOf 그대로 적음) */
export const mapPath = (code: string) => pathOf(code).flatMap((c) => (cityOfGu[c] ? [cityOfGu[c], c] : [c]));
/** 시 이름이 이미 보이는 자리의 구 이름: 수원시팔달구 → 팔달구 */
/** 시·도 단추 순서: 수도권, 강원, 충청, 경상, 전라, 제주 */
const SIDO = "11 41 28 51 36 30 43 44 27 47 26 31 48 52 12 50".split(" ");
export const sidos = () => childrenOf("KR").sort((a, b) => SIDO.indexOf(a.code.slice(3)) - SIDO.indexOf(b.code.slice(3)));

export const guName = (code: string) => { const n = getRegion(code)?.name ?? code; return isPref(code) ? callPref(code) : cityOfGu[code] ? n.slice(whole[cityOfGu[code]].n.length).trim() : n; };

// 제주만 시군구(제주시·서귀포시) 대신 여행 구역 4개로 들어감: 제주 → 동쪽 → 성산읍 (scripts/build-jeju.mjs)
const JEJU_ZONES: Record<string, string> = { "KR-50N": "공항·동문시장", "KR-50E": "성산·우도", "KR-50S": "서귀포·중문", "KR-50W": "애월·협재" };
const JEJU_SGG = /^KR-50\d{3}$/;

/** 기록에 적는 지역 경로. 제주 읍면동은 공식 시군구도 함께 (정복 현황, 예전 버전 앱에서도 맞게) */
export function placePath(code: string): string[] {
  const p = pathOf(code);
  if (/^KR-50\d{8}$/.test(code) && p.length > 2) p.splice(2, 0, code.slice(0, 8));
  return p;
}

/** 경계를 매끈하게 편 땅으로 그리는 단계: 우리나라 전국과 시·도 안쪽 (scripts/build-smooth.py) */
export const smoothUrl = (code: string) => (code === "KR" ? `${base}geo/clay/kr-v.json` : /^KR-\d{2}$/.test(code) ? `${base}geo/clay/${code.slice(3)}-v.json` : null);

/** 하위 행정구역 파일 (한국: 시도·시군구·동, 해외: 1차 행정구역) */
export function childLayerUrl(code: string): string | null {
  if (code === "KR") return `${base}geo/kr/sido.json`;
  if (code === "KR-50") return `${base}geo/kr/sgg/KR-50-zones.json`;
  if (JEJU_SGG.test(code)) return null; // 지도에서는 구역으로 들어감
  if (JEJU_ZONES[code]) return `${base}geo/kr/emd/${code}.json`;
  if (/^KR-\d{2}$/.test(code)) return `${base}geo/kr/sgg/${code}.json`;
  if (isPref(code)) return code.startsWith("JP") ? `${base}geo/jp/m1/${code.slice(3)}.json` : null;
  if (whole[code] && code.startsWith("JP-")) return `${base}geo/jp/m1/${code.slice(3, 5)}-gu.json`;
  if (whole[code]) return childLayerUrl(whole[code].p!); // 시·도 파일에서 그 시의 구만 골라 씀
  if (/^KR-\d{5}$/.test(code)) return `${base}geo/kr/emd/${code}.json`;
  if (index?.[code]?.a) return `${base}geo/world/a1/${code}.json`; // 해외: 나라 → 1차 행정구역(일본 현 등)
  return null;
}

/** 이 지역의 모양이 들어 있는 파일 */
export function shapeUrl(code: string): string | null {
  if (JEJU_SGG.test(code)) return `${base}geo/kr/sgg/KR-50.json`;
  if (/^JP-\d{5}$/.test(code) && cityOfGu[code]) return childLayerUrl(cityOfGu[code]);
  const p = getRegion(code)?.parent;
  return p ? childLayerUrl(p) : WORLD_URL;
}

export const WORLD_URL = `${base}geo/world/admin0.json`;

const cache = new Map<string, Promise<FeatureCollection>>();
export function loadGeo(url: string): Promise<FeatureCollection> {
  if (!cache.has(url)) cache.set(url, fetch(url).then((r) => r.json()));
  return cache.get(url)!;
}

export function levelLabel(code: string): string {
  const l = landOf(code);
  if (l) return isLand(code) ? "나라" : isZone(code) ? l.zone : isPref(code) ? l.unit : "시·구·정·촌";
  if (!code.startsWith("KR")) return code.includes("-") ? "광역 지역" : "나라";
  if (code === "KR") return "나라";
  if (JEJU_ZONES[code]) return JEJU_ZONES[code];
  if (whole[code]) return "시·군·구";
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
    const name = (r.n ?? "").replace(/\s+/g, "");
    const i = name.indexOf(s);
    if (i < 0) continue;
    const reg = getRegion(code)!;
    hits.push({ r: reg, score: (i === 0 ? 0 : 10) + (name.length - s.length) + (r.l === 0 ? -2 : 0) + (r.l === 2 && code.startsWith("JP") ? 5 : 0) }); // 이름이 비슷하면 우리나라부터
  }
  return hits.sort((a, b) => a.score - b.score).slice(0, limit).map((h) => h.r);
}

/** "서울특별시 동작구" 같은 상위 포함 짧은 설명 */
export function regionCaption(code: string): string {
  const p = placePath(code).slice(0, -1).filter((c) => c !== "KR" && !JEJU_ZONES[c]);
  return p.map((c) => getRegion(c)?.name).filter(Boolean).join(" ");
}

// ───────── 해외 도시 (한국어 이름) ─────────
export type City = { name: string; en: string; country: string; lng: number; lat: number };
let cities: City[] | null = null;
let citiesP: Promise<City[]> | null = null;
export function loadCities(): Promise<City[]> {
  citiesP ??= fetch(`${base}geo/world/cities.json`)
    .then((r) => r.json())
    .then((rows: [string, string, string, number, number][]) => (cities = rows.map(([name, en, country, lng, lat]) => ({ name, en, country, lng, lat }))))
    .catch(() => (cities = []));
  return citiesP;
}
/** "삿포로", "오사카", "hakone" → 도시 목록 (인구 많은 순) */
export function searchCities(q: string, limit = 6): City[] {
  if (!cities) return [];
  const s = q.replace(/\s+/g, "").toLowerCase();
  if (s.length < 2) return [];
  const out: City[] = [];
  for (const c of cities) {
    const ko = c.name.replace(/\s+/g, "");
    if (ko.startsWith(s) || ko.replace(/시$/, "") === s || c.en.toLowerCase().startsWith(s)) out.push(c);
    if (out.length >= limit) break;
  }
  return out;
}

/** 현 안의 갈 만한 도시들 자리: 아이치현 → 나고야 */
export async function townSpots(pref: string): Promise<Spot[]> {
  const [w, s, e, n] = getRegion(pref)?.bbox ?? [0, 0, 0, 0], all = (await loadCities()).filter((c) => c.country === pref.slice(0, 2) && c.lng > w - .1 && c.lng < e + .1 && c.lat > s - .1 && c.lat < n + .1);
  return townsIn(pref).flatMap((name) => { const c = all.find((x) => x.name === name || x.name.replace(/[시도]$/, "") === name); return c ? [{ name, at: [c.lng, c.lat] as [number, number] }] : []; });
}
/** 지역 안의 한 자리 (지도에 점으로) */
export type Spot = { name: string; at: [number, number] };

/** 버튼용 짧은 시도 이름: 서울특별시 → 서울, 충청북도 → 충북, 전남광주통합특별시 → 전남·광주 */
export function shortSido(n: string) {
  const fix: Record<string, string> = { 전남광주통합특별시: "전남·광주", 충청북도: "충북", 충청남도: "충남", 경상북도: "경북", 경상남도: "경남", 전라남도: "전남", 전라북도: "전북" };
  return fix[n] ?? n.replace(/(특별자치시|특별자치도|특별시|광역시|도)$/, "");
}
