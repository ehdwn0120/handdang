// 길 안내: 경치 좋은 길 찾기 + 네이버 지도·카카오내비로 넘기기
// 시간은 직선거리 × 1.3 ÷ 시속 60km로 어림 (그래서 항상 '약')
import { distM, type Here } from "./here";
import { searchKakao } from "./poi";

export type Stop = { name: string; lat: number; lng: number };
export type Scenic = Stop & { kind: string; min: number };

const KAKAO_KEY = import.meta.env.VITE_KAKAO_JS_KEY as string | undefined;
export const MAX_DETOUR = 20;
/** 시속 60km면 1km = 1분 */
const minutes = (m: number) => (m * 1.3) / 1000;
export const detourMin = (o: Here, s: Here, t: Here) => minutes(distM(o, s) + distM(s, t) - distM(o, t));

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

/** 들를 곳 순서: 출발지에서 가까운 순, 가장 먼 곳이 도착지. 경유지는 3곳까지 */
export function planStops(from: Here, stops: Stop[], fallback: Stop, scenic?: Stop | null) {
  const all = [...stops];
  if (!all.length) all.push(fallback);
  all.sort((a, b) => distM(from, a) - distM(from, b));
  const dest = all.pop()!;
  let via = all;
  if (scenic) via = [scenic, ...via.slice(0, 2)].sort((a, b) => distM(from, a) - distM(from, b));
  const dropped = Math.max(0, all.length - (scenic ? 2 : 3));
  return { dest, via: via.slice(0, 3), dropped };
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

type KakaoSdk = { isInitialized(): boolean; init(k: string): void; Navi: { start(o: object): void } };
let sdk: Promise<KakaoSdk> | null = null;
function loadSdk(): Promise<KakaoSdk> {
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
