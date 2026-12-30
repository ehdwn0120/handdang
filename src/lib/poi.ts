// 가게·장소 검색
//  국내: 카카오 로컬 (카카오맵 JS SDK, 도메인을 등록한 JavaScript 키 — 브라우저에 노출되는 용도의 키)
//  해외: OpenStreetMap Photon (키 불필요). 구글 Places는 키를 받으면 추가
import { callPref } from "../geo/japan";
import type { Poi } from "../data/db";
import { distM } from "./here";

export type PoiHit = { name: string; lat: number; lng: number; country: string; poi: Poi; caption: string };

const KAKAO_KEY = import.meta.env.VITE_KAKAO_JS_KEY as string | undefined;
export const hasKakao = !!KAKAO_KEY;

type KakaoPlace = {
  id: string; place_name: string; address_name: string; road_address_name: string;
  category_name: string; category_group_name: string; phone: string; place_url: string; x: string; y: string;
};
declare global {
  interface Window { kakao?: any } // eslint-disable-line @typescript-eslint/no-explicit-any
}

let kakaoReady: Promise<void> | null = null;
function loadKakao(): Promise<void> {
  if (!KAKAO_KEY) return Promise.reject(new Error("no kakao key"));
  kakaoReady ??= new Promise<void>((res, rej) => {
    const s = document.createElement("script");
    s.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${KAKAO_KEY}&libraries=services&autoload=false`;
    s.onload = () => window.kakao.maps.load(() => res());
    s.onerror = () => { kakaoReady = null; rej(new Error("kakao sdk")); };
    document.head.appendChild(s);
  });
  return kakaoReady;
}

/** 기록 폼을 열 때 미리 불러 두기 (첫 검색이 느리지 않게) */
export function preloadKakao() {
  if (KAKAO_KEY) loadKakao().catch(() => {});
}

/** near가 있으면 그 근처 radius(기본 3km) 안을 가까운 순으로 (byAccuracy면 정확도순) */
export async function searchKakao(q: string, near?: { lat: number; lng: number } | null, radius = 3000, byAccuracy = false): Promise<PoiHit[]> {
  await loadKakao();
  const places = new window.kakao.maps.services.Places();
  return new Promise((res) => {
    places.keywordSearch(q, (data: KakaoPlace[], status: string) => {
      if (status !== window.kakao.maps.services.Status.OK) return res([]);
      res(data.map((d) => ({
        name: d.place_name,
        lat: Number(d.y),
        lng: Number(d.x),
        country: "KR",
        caption: `${d.category_group_name || d.category_name.split(" > ").at(-1) || ""} · ${d.road_address_name || d.address_name}`,
        poi: {
          source: "kakao", id: d.id, address: d.road_address_name || d.address_name,
          category: d.category_name.split(" > ").slice(-2).join(" > "), phone: d.phone, url: d.place_url,
        },
      })));
    }, near
      ? { size: 15, x: near.lng, y: near.lat, radius: Math.min(20000, Math.round(radius)), sort: window.kakao.maps.services.SortBy[byAccuracy ? "ACCURACY" : "DISTANCE"] }
      : { size: 15 });
  });
}

export type Addr = { name: string; address: string; lat: number; lng: number };

/** 집 주소 찾기: 도로명·지번 주소가 먼저, 그다음 건물·아파트 이름 */
export async function searchAddress(q: string): Promise<Addr[]> {
  await loadKakao();
  const s = window.kakao.maps.services;
  const byAddr = new Promise<Addr[]>((res) => new s.Geocoder().addressSearch(q, (d: KakaoAddr[], st: string) =>
    res(st !== s.Status.OK ? [] : d.map((a) => ({ name: a.road_address?.building_name ?? "", address: a.road_address?.address_name || a.address_name, lat: Number(a.y), lng: Number(a.x) })))));
  const [a, b] = await Promise.all([byAddr, searchKakao(q)]);
  const seen = new Set(a.map((x) => x.address));
  return [...a, ...b.map((x) => ({ name: x.name, address: x.poi.address ?? "", lat: x.lat, lng: x.lng })).filter((x) => !seen.has(x.address))].slice(0, 12);
}
type KakaoAddr = { address_name: string; x: string; y: string; road_address: { address_name: string; building_name: string } | null };

/** 좌표 → 주소 (없으면 빈 글자) */
export async function addressAt(p: { lat: number; lng: number }): Promise<string> {
  await loadKakao();
  const s = window.kakao.maps.services;
  return new Promise((res) => new s.Geocoder().coord2Address(p.lng, p.lat, (d: { road_address: { address_name: string } | null; address: { address_name: string } | null }[], st: string) =>
    res(st === s.Status.OK ? d[0]?.road_address?.address_name ?? d[0]?.address?.address_name ?? "" : "")));
}

/** 카카오 분류 검색 (FD6 음식점, CE7 카페, AT4 관광명소는 정확도순, PK6 주차장은 가까운 순) — 그 지점 반경 안 */
export async function searchKakaoCategory(code: "FD6" | "CE7" | "AT4" | "PK6", at: { lat: number; lng: number }, radius: number): Promise<PoiHit[]> {
  await loadKakao();
  const k = window.kakao.maps;
  return new Promise((res) => {
    new k.services.Places().categorySearch(code, (data: KakaoPlace[], status: string) => {
      if (status !== k.services.Status.OK) return res([]);
      res(data.map((d) => ({
        name: d.place_name, lat: Number(d.y), lng: Number(d.x), country: "KR",
        caption: d.category_name.split(" > ").at(-1) || d.category_group_name,
        poi: {
          source: "kakao", id: d.id, address: d.road_address_name || d.address_name,
          category: d.category_name.split(" > ").slice(-2).join(" > "), phone: d.phone, url: d.place_url,
        },
      })));
    }, { location: new k.LatLng(at.lat, at.lng), radius: Math.round(radius), sort: code === "PK6" ? k.services.SortBy.DISTANCE : k.services.SortBy.ACCURACY, size: 15 });
  });
}

/** 이름 견주기용: 빈칸과 끝의 "본점"을 뺌 */
export const squash = (t: string) => t.replace(/\s*본점$/, "").replace(/\s+/g, "");
/** 이름 견주기: 괄호·기호까지 뺌 */
const plain = (t: string) => squash(t.replace(/[([].*?[)\]]/g, "")).replace(/[^가-힣a-z0-9]/gi, "").toLowerCase();
/** 앞에 붙은 지역 이름까지 뺌 ("부여 부소산성" → "부소산성"). where: 주소나 시군구 이름 */
export function bareName(name: string, where = ""): string {
  let t = plain(name);
  for (const w of where.split(" ").slice(0, 3)) {
    const root = w.replace(/(특별자치|특별|광역)?[시도군구읍면동]$/, "");
    if (root.length > 1 && t.startsWith(root) && t.length > root.length + 1) t = t.slice(root.length);
  }
  return t;
}
/** 화면에 부를 짧은 이름: 괄호 설명 뺌 */
export const nick = (name: string) => name.replace(/\s*[([].*?[)\]]/g, "").trim() || name;
/** 같은 곳인지 (번호가 같거나, 이름이 같고 1km 안) */
/** 사진·후기를 찾을 때 앞에 붙이는 지역 이름 */
export const areaOf = (h: PoiHit) => (h.poi.source === "jp" ? callPref(h.poi.id.slice(0, 5)) : h.poi.address.split(" ").slice(0, 2).join(" "));
/** 구글 지도에서 찾을 말: 일본은 "일본어 이름, 현", 직접 적은 가게는 이름만 믿을 수 있음, 나머지는 좌표 */
const forGoogle = (name: string, p: { lat: number | null; lng: number | null; poi?: Poi | null }) => encodeURIComponent(
  p.lat != null && p.lng != null && !/kakao|jp|mine/.test(p.poi?.source ?? "") ? `${p.lat},${p.lng}` : p.poi?.source === "jp" && p.poi.address.includes(",") ? p.poi.address : `${name} ${p.poi?.address ?? ""}`.trim());
/** 해외: 지금 있는 곳에서 거기까지 (출발지를 비우면 구글이 지금 위치로) */
export const wayLink = (name: string, p: Parameters<typeof forGoogle>[1]) => `https://www.google.com/maps/dir/?api=1&destination=${forGoogle(name, p)}&travelmode=${p.poi?.source === "jp" ? "transit" : "driving"}`;
const WALK = 1500;
/** 해외: 두 곳 사이. 걸을 만하면 걷기, 아니면 전철·버스 (한국에서 온 사람은 차가 없을 때가 많음) */
export const legLink = (a: PoiHit, b: PoiHit) => `https://www.google.com/maps/dir/?api=1&origin=${forGoogle(a.name, a)}&destination=${forGoogle(b.name, b)}&travelmode=${distM(a, b) <= WALK ? "walking" : "transit"}`;
/** 해외: 순서대로 도는 길. 들르는 곳을 따로 적는 주소(api=1&waypoints)는 구글 지도 앱이 한 곳을 빠뜨려서 순서대로 이어 적음. 한 번에 다섯 곳 (앞 묶음의 끝에서 이어서) */
export function dayLinks(stops: PoiHit[]): { from: number; to: number; href: string }[] {
  const out = [];
  for (let i = 0; i < stops.length - 1; i += 4) {
    const at = stops.slice(i, i + 5).map((h) => forGoogle(h.name, h));
    // 이동 방법을 안 적으면 구글이 마지막에 쓰던 것(자전거 등)으로 엶. 모두 걸을 만하면 걷기(3e2), 아니면 차(3e0). 여러 곳은 전철이 안 됨
    const near = stops.slice(i, i + 5).every((h, k, xs) => !k || distM(xs[k - 1], h) <= WALK);
    out.push({ from: i + 1, to: i + at.length, href: `https://www.google.com/maps/dir/${at.join("/")}/data=!4m2!4m1!3e${near ? 2 : 0}` });
  }
  return out;
}
/** 지도 앱 주소. 일본은 카카오맵에 없어서 구글 지도에서 일본어 이름으로 */
export const mapLink = (h: PoiHit) => (h.poi.url ? h.poi.url.replace(/^http:/, "https:")
  : h.country === "JP" ? `https://www.google.com/maps/search/?api=1&query=${forGoogle(h.name, h)}`
  : `https://map.kakao.com/link/map/${encodeURIComponent(h.name)},${h.lat},${h.lng}`);
export const samePlace = (a: PoiHit, b: PoiHit) => (a.poi.source === b.poi.source && a.poi.id === b.poi.id) || (bareName(a.name, a.poi.address) === bareName(b.name, b.poi.address) && distM(a, b) < 1000);
const lots = new Map<string, Promise<PoiHit | null>>();
/** 걸어갈 만한(500m) 주차장 하나: 가게 이름이 붙은 곳 → 공영 → 가장 가까운 곳. 같은 가게는 한 번만 찾음 */
export function parkingNear(h: PoiHit): Promise<PoiHit | null> {
  const k = `${h.lat},${h.lng}`;
  if (!lots.has(k)) {
    const p = searchKakaoCategory("PK6", h, 500).then((xs) => {
      const ok = xs.filter((x) => !/전용|직원|거주자|아파트|전기차|충전/.test(x.name));
      return ok.find((x) => squash(x.name).includes(squash(h.name))) ?? ok.find((x) => x.name.includes("공영")) ?? ok[0] ?? null;
    });
    p.catch(() => lots.delete(k)); // 실패는 다음에 다시
    lots.set(k, p);
  }
  return lots.get(k)!;
}

type PhotonFeature = {
  geometry: { coordinates: [number, number] };
  properties: {
    osm_id: number; osm_type: string; osm_key: string; osm_value: string; name?: string;
    countrycode?: string; country?: string; state?: string; city?: string; district?: string; locality?: string; street?: string; type?: string; housenumber?: string;
  };
};

/** bias: 이미 고른 해외 지역 중심 [lng, lat] — 그 근처 결과가 먼저 나옴 */
export async function searchPhoton(q: string, signal?: AbortSignal, bias?: [number, number] | null): Promise<PoiHit[]> {
  const b = bias ? `&lon=${bias[0]}&lat=${bias[1]}&location_bias_scale=0.3` : "";
  const url = `https://photon.komoot.io/api/?limit=10&lang=en${b}&q=${encodeURIComponent(q)}`;
  // 가끔 연결이 끊기거나 잠깐 막힘 → 한 번만 다시
  const r = await fetch(url, { signal }).catch(async (e) => {
    if (signal?.aborted) throw e;
    await new Promise((res) => setTimeout(res, 700));
    return fetch(url, { signal });
  });
  if (!r.ok) return [];
  const j: { features: PhotonFeature[] } = await r.json();
  return j.features
    .filter((f) => f.properties.name && f.properties.countrycode && f.properties.countrycode !== "KR")
    // 우편번호(예: 279-0031)는 장소 이름으로 쓸 수 없어서 뺌
    .filter((f) => f.properties.osm_value !== "postcode" && f.properties.type !== "postcode" && !/^[\d\s-]+$/.test(f.properties.name!))
    .map((f) => {
      const p = f.properties;
      const where = [p.city ?? p.district, p.state, p.country].filter(Boolean).join(", ");
      const addr = [p.street && `${p.street} ${p.housenumber ?? ""}`.trim(), where].filter(Boolean).join(", ");
      return {
        name: p.name!,
        lat: f.geometry.coordinates[1],
        lng: f.geometry.coordinates[0],
        country: p.countrycode!,
        // 같은 이름 지점이 여럿이면 구별되게 동네·거리까지
        caption: `${osmLabel(p.osm_key, p.osm_value)} · ${[p.street, p.district ?? p.locality, p.city ?? p.state].filter(Boolean).join(", ") || where}`,
        poi: {
          source: "osm" as const, id: `${p.osm_type}${p.osm_id}`, address: addr,
          category: osmLabel(p.osm_key, p.osm_value), phone: "",
          url: `https://www.openstreetmap.org/${({ N: "node", W: "way", R: "relation" } as Record<string, string>)[p.osm_type] ?? "node"}/${p.osm_id}`,
        },
      };
    });
}

type NomItem = {
  osm_type: string; osm_id: number; lat: string; lon: string; name: string; display_name: string;
  category: string; type: string; address?: { country_code?: string; city?: string; town?: string; state?: string; country?: string };
};

/** 한글 해외 지명 (예: 도톤보리) — Nominatim은 초당 1회 제한이라 버튼을 누를 때만 */
export async function searchNominatim(q: string): Promise<PoiHit[]> {
  const r = await fetch(
    `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=8&accept-language=ko&q=${encodeURIComponent(q)}`,
  );
  if (!r.ok) return [];
  const j: NomItem[] = await r.json();
  return j
    .filter((d) => d.address?.country_code && d.address.country_code !== "kr" && d.type !== "postcode" && !/^[\d\s-]+$/.test(d.name || ""))
    .map((d) => {
      const a = d.address!;
      const where = [a.city ?? a.town, a.state, a.country].filter(Boolean).join(", ");
      const t = d.osm_type[0].toUpperCase();
      return {
        name: d.name || d.display_name.split(",")[0],
        lat: Number(d.lat),
        lng: Number(d.lon),
        country: a.country_code!.toUpperCase(),
        caption: `${osmLabel(d.category, d.type)} · ${where}`,
        poi: {
          source: "osm" as const, id: `${t}${d.osm_id}`, address: d.display_name, category: osmLabel(d.category, d.type), phone: "",
          url: `https://www.openstreetmap.org/${d.osm_type}/${d.osm_id}`,
        },
      };
    });
}

export const hasHangul = (s: string) => /[가-힣]/.test(s);

const OSM_KO: Record<string, string> = {
  restaurant: "음식점", cafe: "카페", bar: "바", pub: "펍", fast_food: "패스트푸드", bakery: "빵집",
  hotel: "호텔", hostel: "호스텔", guest_house: "게스트하우스", attraction: "관광지", museum: "박물관",
  viewpoint: "전망대", park: "공원", temple: "사원", shrine: "신사", place_of_worship: "종교시설",
  city: "도시", town: "마을", village: "마을", suburb: "동네", neighbourhood: "동네", station: "역",
  aerodrome: "공항", beach: "해변", mall: "쇼핑몰", supermarket: "마트", marketplace: "시장",
};
function osmLabel(key: string, value: string) {
  return OSM_KO[value] ?? (key === "place" ? "지역" : key === "tourism" ? "관광" : key === "amenity" ? "시설" : key === "shop" ? "가게" : "장소");
}

/** 다른 지도 앱에서 열기 */
export function mapLinks(name: string, p: { lat: number | null; lng: number | null; poi?: Poi | null; regionCode?: string }) {
  const links: { label: string; href: string }[] = [];
  if (p.poi?.source === "kakao") links.push({ label: "카카오맵", href: p.poi.url });
  const abroad = !!p.regionCode && !p.regionCode.startsWith("KR");
  if (abroad) links.push({ label: "가는 길", href: wayLink(name, p) });
  else links.push({ label: "네이버 지도", href: `https://map.naver.com/p/search/${encodeURIComponent(name + (p.poi?.address && p.poi.source !== "jp" ? " " + p.poi.address.split(" ").slice(0, 3).join(" ") : ""))}` });
  links.push({
    label: "구글 지도",
    href: `https://www.google.com/maps/search/?api=1&query=${forGoogle(name, p)}`,
  });
  return links;
}
