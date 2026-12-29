// 길 안내: 경치 좋은 길 찾기 + 네이버 지도·카카오내비로 넘기기
// 시간은 직선거리 × 1.3 ÷ 시속 60km로 어림 (그래서 항상 '약')
import { distM, type Here } from "./here";
import { searchKakao } from "./poi";
import { callFn } from "./tour";
import { getRegion } from "../geo/regions";

export type Stop = { name: string; lat: number; lng: number };
export type Scenic = Stop & { kind: string; min: number };

const KAKAO_KEY = import.meta.env.VITE_KAKAO_JS_KEY as string | undefined;
export const MAX_DETOUR = 20;
/** 시속 60km면 1km = 1분 */
const minutes = (m: number) => (m * 1.3) / 1000;
const detourMin = (o: Here, s: Here, t: Here) => minutes(distM(o, s) + distM(s, t) - distM(o, t));

const KINDS: [string, RegExp][] = [
  ["해안도로", /해안|바닷|해변|해수욕/],
  ["드라이브코스", /드라이브|도로|고개|길$/],
  ["전망대", /전망|뷰|조망/],
];
const NOT_SCENIC = /음식점|카페|숙박|부동산|주차장|편의점|병원|학원|가게|미용/;

/** 출발→도착 사이에서 20분 안에 들를 수 있는 경치 좋은 곳 (해안도로 > 드라이브코스 > 전망대, 같은 종류는 덜 돌아가는 순) */
export async function findScenic(o: Here, t: Here): Promise<Scenic[]> {
  const d = distM(o, t);
  const fracs = d < 30_000 ? [0.5] : [0.25, 0.5, 0.75];
  const r = Math.min(20_000, Math.max(5_000, d / 4));
  const seen = new Set<string>();
  const out: Scenic[] = [];
  await Promise.all(KINDS.flatMap(([term, re], ki) => fracs.map(async (f) => {
    const at = { lat: o.lat + (t.lat - o.lat) * f, lng: o.lng + (t.lng - o.lng) * f };
    const hits = await searchKakao(term, at, r, true).catch(() => []);
    for (const h of hits) {
      if (seen.has(h.poi.id) || !re.test(h.name) || NOT_SCENIC.test(h.poi.category)) continue;
      if (distM(h, o) < 2_000 || distM(h, t) < 2_000) continue;
      const m = detourMin(o, h, t);
      if (m > MAX_DETOUR) continue;
      seen.add(h.poi.id);
      out.push({ name: h.name, lat: h.lat, lng: h.lng, kind: KINDS[ki][0], min: Math.max(1, Math.round(m)) });
    }
  })));
  const rank = (s: Scenic) => KINDS.findIndex(([k]) => k === s.kind);
  return out.sort((a, b) => rank(a) - rank(b) || a.min - b.min).slice(0, 3);
}

export const idOf = (s: Here) => `${s.lat},${s.lng}`;

/** 출발지에서 모두 도는 짧은 순서 (직선거리 기준). 1·2등을 돌려주고, 진짜 도로 비교는 review에서 */
export function bestOrders<T extends Here>(from: Here, stops: T[]): T[][] {
  if (stops.length > 7) { // 너무 많으면 가까운 곳부터 차례로
    const left = [...stops], out: T[] = [];
    for (let at = from; left.length; at = out.at(-1)!) out.push(left.splice(left.reduce((b, x, i) => (distM(at, x) < distM(at, left[b]) ? i : b), 0), 1)[0]);
    return [out];
  }
  const found: { d: number; o: T[] }[] = [];
  const walk = (at: Here, d: number, done: T[], left: T[]) => {
    if (!left.length) {
      found.push({ d, o: done });
      if (found.length > 2) found.sort((a, b) => a.d - b.d).pop();
      return;
    }
    left.forEach((x, i) => walk(x, d + distM(at, x), [...done, x], left.filter((_, k) => k !== i)));
  };
  walk(from, 0, [], stops);
  return found.sort((a, b) => a.d - b.d).map((f) => f.o);
}

/** 출발지를 정하지 않고 모두 도는 짧은 순서 (직선거리) */
export function dayOrder<T extends Here>(stops: T[]): T[] {
  const long = (o: Here[]) => o.reduce((a, x, i) => a + (i ? distM(o[i - 1], x) : 0), 0);
  return stops.map((s) => [s, ...bestOrders(s, stops.filter((x) => x !== s))[0]])
    .reduce<T[]>((a, b) => (!a.length || long(b) < long(a) ? b : a), []);
}

type Leg = { m: number; s: number };
const roads = new Map<string, Promise<Leg[]>>();
/** 실제 도로 거리·시간 (서버 기능 route → 카카오). 같은 길은 앱을 켜 둔 동안 한 번만 물어봄 */
function road(points: Here[]): Promise<Leg[]> {
  const k = points.map(idOf).join("|");
  if (!roads.has(k)) {
    const late = new Promise<never>((_, no) => setTimeout(() => no(new Error("오래 걸림")), 8000));
    const p = Promise.race([callFn("route", { points: points.map((x) => [x.lng, x.lat]) }).then((t) => JSON.parse(t).legs as Leg[]), late]);
    p.catch(() => roads.delete(k)); // 실패는 다음에 다시
    roads.set(k, p);
  }
  return roads.get(k)!;
}
const sum = (ls: Leg[]) => ls.reduce((a, l) => a + l.s, 0) / 60;

/** 이만큼(분) 돌아가면 '빼고 가기', 한 번에 이만큼 달리면 '중간에 들르기'를 권함 */
const FAR = 30, LONG = 60;
type Tip = { kind: "far"; stop: Stop; min: number } | { kind: "rest"; stop: Stop; min: number; from: string; to: string; leg: number };
export type Review = { order: Stop[]; legs: Leg[]; tips: Tip[] };

/** 동선 검토: 진짜 도로로 가장 빠른 순서 + 조언 최대 2개. fixed면 순서는 그대로 두고 시간만. 도로 시간을 못 받으면 Error */
export async function review(from: Here, stops: Stop[], fixed: boolean, scenic?: Stop | null): Promise<Review> {
  const tried = await Promise.all((fixed ? [stops] : bestOrders(from, stops)).map(async (order) => ({ order, legs: await road([from, ...order]) })));
  const { order, legs } = tried.reduce((a, b) => (sum(b.legs) < sum(a.legs) ? b : a));
  const at = (i: number): Here => (i < 0 ? from : order[i]);
  const detour = (i: number) => distM(at(i - 1), order[i]) + (i + 1 < order.length ? distM(order[i], order[i + 1]) - distM(at(i - 1), order[i + 1]) : 0);

  const far = async (): Promise<Tip | null> => {
    if (order.length < 2) return null;
    const own = scenic ? order.findIndex((s) => idOf(s) === idOf(scenic)) : -1;
    const i = own >= 0 ? own : order.reduce((b, _, k) => (detour(k) > detour(b) ? k : b), 0);
    const min = Math.round(sum(legs) - sum(await road([from, ...order.filter((_, k) => k !== i)])));
    return min >= (own >= 0 ? 1 : FAR) ? { kind: "far", stop: order[i], min } : null;
  };
  const rest = async (): Promise<Tip | null> => {
    const i = legs.reduce((b, l, k) => (l.s > legs[b].s ? k : b), 0);
    if (scenic || legs[i].s < LONG * 60) return null;
    const s = (await findScenic(at(i - 1), order[i])).find((x) => !order.some((o) => idOf(o) === idOf(x)));
    if (!s) return null;
    const min = Math.max(1, Math.round(sum(await road([from, ...order.slice(0, i), s, ...order.slice(i)])) - sum(legs)));
    return min > FAR ? null : { kind: "rest", stop: s, min, from: i ? order[i - 1].name : "출발지", to: order[i].name, leg: Math.round(legs[i].s / 60) };
  };
  const tips = await Promise.all([far(), rest()].map((p) => p.catch(() => null))); // 조언은 못 받아도 순서·시간은 보여 줌
  return { order, legs, tips: tips.filter((t) => t !== null) };
}

export const fmtMin = (x: number) => {
  const m = Math.max(1, Math.round(x)), h = Math.floor(m / 60);
  return h ? `${h}시간${m % 60 ? ` ${m % 60}분` : ""}` : `${m}분`;
};

const ZONE_SPOT: Record<string, string> = { "KR-50N": "제주시청", "KR-50E": "성산일출봉", "KR-50S": "서귀포시청", "KR-50W": "협재해수욕장" };
/** 담은 곳이 없을 때 갈 곳: 군청·구청·시청·도청, 읍면동은 행정복지센터. 제주 구역은 대표 장소. 못 찾으면 null */
export async function findOffice(code: string): Promise<Stop | null> {
  const r = getRegion(code);
  if (!r) return null;
  const small = /^KR-\d{10}$/.test(code);
  const up = small ? getRegion(code.slice(0, 8))?.name : r.level === 2 ? getRegion(r.parent)?.name : "";
  const q = ZONE_SPOT[code] ?? `${up ?? ""} ${r.name}${small ? " 행정복지센터" : "청"}`.trim();
  const [w, s, e, n] = r.bbox, edge = 0.02;
  const h = (await searchKakao(q)).find((x) => (ZONE_SPOT[code] ? x.name.includes(q)
    : /(시|군|구|도)청$|행정복지센터|주민센터|(읍|면|동)사무소/.test(x.poi.category)
      && (x.name === `${r.name}청` || (x.lng > w - edge && x.lng < e + edge && x.lat > s - edge && x.lat < n + edge)))); // 옹진군청처럼 지역 밖에 있는 곳은 이름으로
  return h ? { name: h.name.replace(/\s*\(.*?\)/g, ""), lat: h.lat, lng: h.lng } : null;
}

/** 네이버 지도 앱 (출발지 없으면 지금 위치에서) */
export function openNaver(dest: Stop, via: Stop[], start?: Stop | null) {
  const q = new URLSearchParams();
  if (start) { q.set("slat", String(start.lat)); q.set("slng", String(start.lng)); q.set("sname", start.name); }
  q.set("dlat", String(dest.lat)); q.set("dlng", String(dest.lng)); q.set("dname", dest.name);
  via.forEach((v, i) => { q.set(`v${i + 1}lat`, String(v.lat)); q.set(`v${i + 1}lng`, String(v.lng)); q.set(`v${i + 1}name`, v.name); });
  q.set("appname", location.origin + location.pathname);
  // 안드로이드 크롬은 nmap:// 를 막아서 intent 주소로 (앱이 없으면 플레이스토어로)
  location.href = /Android/i.test(navigator.userAgent)
    ? `intent://route/car?${q}#Intent;scheme=nmap;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;package=com.nhn.android.nmap;end`
    : `nmap://route/car?${q}`;
}

type KakaoSdk = { isInitialized(): boolean; init(k: string): void; Navi: { start(o: object): void }; Share: { sendDefault(o: object): void } };
let sdk: Promise<KakaoSdk> | null = null;
export function loadSdk(): Promise<KakaoSdk> {
  sdk ??= new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = "https://t1.kakaocdn.net/kakao_js_sdk/2.8.4/kakao.min.js";
    s.integrity = "sha384-BGX7Wb16GmRFagri4bLJV2DgipVZaU2AI812GZtHtHzzDQJnfHasDXN5houxv45w";
    s.crossOrigin = "anonymous";
    s.onload = () => {
      const K = (window as unknown as { Kakao: KakaoSdk }).Kakao;
      if (!K.isInitialized()) K.init(KAKAO_KEY!);
      res(K);
    };
    s.onerror = () => { sdk = null; rej(new Error("kakao js sdk")); };
    document.head.appendChild(s);
  });
  return sdk;
}

/** 카카오내비 앱. 경유지가 거절되면 도착지만 넘김. 앱이 없으면 설치 화면으로 */
export async function openKakao(dest: Stop, via: Stop[], start?: Stop | null) {
  if (!KAKAO_KEY) throw new Error("no kakao key");
  const K = await loadSdk();
  const base = {
    name: dest.name, x: dest.lng, y: dest.lat, coordType: "wgs84",
    ...(start ? { sX: start.lng, sY: start.lat } : {}),
  };
  try {
    K.Navi.start({ ...base, ...(via.length ? { viaPoints: via.map((v) => ({ name: v.name, x: v.lng, y: v.lat })) } : {}) });
  } catch (e) {
    console.warn("kakao navi via", e);
    K.Navi.start(base);
  }
}
