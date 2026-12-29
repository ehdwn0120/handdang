import { isApp } from "./native";

/** 내 위치 (검색 '내 근처'용). 한 번 거절하면 다시 묻지 않음 */
export type Here = { lat: number; lng: number };
let cached: { at: number; pos: Here } | null = null;
let denied = 0; // 거절당한 때
let pending: Promise<Here | null> | null = null;

const ask = (o: PositionOptions) => new Promise<GeolocationPosition>((y, n) => navigator.geolocation.getCurrentPosition(y, n, { maximumAge: 10 * 60_000, ...o }));
const refused = (e: unknown) => (e as GeolocationPositionError).code === 1;
/** 거절한 뒤에 폰 설정에서 켰을 수 있음. 앱은 상태를 물어볼 길이 없어 1분 뒤부터 다시 확인 (안드로이드는 두 번 거절하면 창을 띄우지 않음) */
async function allowed() {
  if (isApp) return Date.now() - denied > 60_000;
  return (await navigator.permissions?.query({ name: "geolocation" }).catch(() => null))?.state === "granted";
}

/** 위치를 못 쓰게 해 둠 */
export const refusedHere = () => !!denied;

/** again: 버튼을 직접 눌렀을 때는 앞서 거절했어도 다시 확인 */
export function getHere(again = false): Promise<Here | null> {
  if (!("geolocation" in navigator)) return Promise.resolve(null);
  if (cached && Date.now() - cached.at < 10 * 60_000) return Promise.resolve(cached.pos);
  pending ??= (async () => {
    if (denied && !again && !(await allowed())) return null;
    try {
      // 와이파이·기지국으로 먼저 찾고, 안 되면 GPS로 한 번 더 (건물 안에서는 오래 걸림)
      const p = await ask({ timeout: 10_000 }).catch((e) => { if (refused(e)) throw e; return ask({ enableHighAccuracy: true, timeout: 20_000 }); });
      denied = 0;
      cached = { at: Date.now(), pos: { lat: p.coords.latitude, lng: p.coords.longitude } };
      return cached.pos;
    } catch (e) {
      if (refused(e)) denied = Date.now();
      return null;
    }
  })().finally(() => { pending = null; });
  return pending;
}

/** 두 점 사이 거리 (m) */
export function distM(a: Here, b: Here) {
  const R = 6371e3, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
export const fmtDist = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10}m` : `${(m / 1000).toFixed(1)}km`);
export const inKorea = (p: Here) => p.lat > 32.8 && p.lat < 38.9 && p.lng > 124 && p.lng < 132 && !(p.lng > 129 && p.lat < 34.9); // 후쿠오카·쓰시마 빼고
