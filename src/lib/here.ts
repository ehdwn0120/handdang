/** 내 위치 (검색 '내 근처'용). 한 번 거절하면 다시 묻지 않음 */
export type Here = { lat: number; lng: number };
let cached: { at: number; pos: Here } | null = null;
let denied = false;
let pending: Promise<Here | null> | null = null;

/** again: 버튼을 직접 눌렀을 때는 앞서 거절했어도 다시 확인 */
export function getHere(again = false): Promise<Here | null> {
  if ((denied && !again) || !("geolocation" in navigator)) return Promise.resolve(null);
  if (cached && Date.now() - cached.at < 10 * 60_000) return Promise.resolve(cached.pos);
  if (pending) return pending;
  pending = new Promise<Here | null>((res) => {
    navigator.geolocation.getCurrentPosition(
      (p) => {
        cached = { at: Date.now(), pos: { lat: p.coords.latitude, lng: p.coords.longitude } };
        res(cached.pos);
      },
      (e) => { if (e.code === e.PERMISSION_DENIED) denied = true; res(null); },
      { enableHighAccuracy: false, timeout: 6000, maximumAge: 10 * 60_000 },
    );
  }).finally(() => { pending = null; });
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
export const inKorea = (p: Here) => p.lat > 32.8 && p.lat < 38.9 && p.lng > 124 && p.lng < 132;
