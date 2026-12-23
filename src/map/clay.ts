// 입체 점토 지도: 색 없는 3D 그림(art/map.py로 만듦)에 다녀온 만큼 색을 입혀 지도 위에 덮음
type Clay = { at: [[number, number], [number, number], [number, number], [number, number]]; codes: string[]; far?: GeoJSON.FeatureCollection; names?: Record<string, [number, number]>; canvas: HTMLCanvasElement; art: ImageData; ids: Uint8ClampedArray };
const cache = new Map<string, Promise<Clay | null>>();

/** 이 지역의 점토 지도. 없거나 못 불러오면 null (그러면 평면 지도 그대로) */
export function loadClay(key: string): Promise<Clay | null> {
  const f = key === "KR" ? "kr" : /^KR-(\d{2})$/.exec(key)?.[1]; // 전국과 시·도 안쪽
  if (!f) return Promise.resolve(null);
  if (!cache.has(key)) cache.set(key, build(`geo/clay/${f}`).catch(() => { cache.delete(key); return null; }));
  return cache.get(key)!;
}

async function build(path: string): Promise<Clay> {
  const pixels = async (url: string) => {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
    const x = canvas.getContext("2d", { willReadFrequently: true })!;
    x.drawImage(img, 0, 0);
    return { canvas, data: x.getImageData(0, 0, canvas.width, canvas.height) };
  };
  const [meta, art, id] = await Promise.all([fetch(`${path}.json`).then((r) => r.json()), pixels(`${path}.webp`), pixels(`${path}-id.png`)]);
  return { at: meta.at, codes: meta.codes, far: meta.far, names: meta.names, canvas: art.canvas, art: art.data, ids: id.data.data };
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const WARM = [0.75, 1.1, 1.5]; // 그늘을 회색 대신 따뜻한 색으로
const TOP = 240; // 그림에서 땅 윗면의 밝기

/** color(code) = 땅 색, base = 흰 받침 색 */
export function tint(c: Clay, color: (code: string) => string, base: string) {
  const land = c.codes.map((code) => rgb(color(code)));
  const table = [rgb(base).map((v) => Uint8ClampedArray.from({ length: 256 }, (_, i) => (v * i) / 255)),
    ...land.map((col) => col.map((v, k) => Uint8ClampedArray.from({ length: 256 }, (_, i) => v * (i / TOP) ** WARM[k])))];
  const out = new ImageData(c.art.width, c.art.height), a = c.art.data, o = out.data;
  for (let i = 0; i < a.length; i += 4) {
    if (!a[i + 3]) continue;
    const t = table[c.ids[i]] ?? table[0];
    o[i] = t[0][a[i]]; o[i + 1] = t[1][a[i + 1]]; o[i + 2] = t[2][a[i + 2]]; o[i + 3] = a[i + 3];
  }
  c.canvas.getContext("2d")!.putImageData(out, 0, 0);
}

const merc = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
/** 그림에서 누른 자리의 지역. 둥글게 편 경계 그대로라 보이는 땅이 눌림 (받침·바다면 null) */
export function clayAt(c: Clay, lng: number, lat: number): string | null {
  const [[w, n], , [e, s]] = c.at;
  const x = Math.floor(((lng - w) / (e - w)) * c.art.width), y = Math.floor(((merc(n) - merc(lat)) / (merc(n) - merc(s))) * c.art.height);
  if (x < 0 || y < 0 || x >= c.art.width || y >= c.art.height) return null;
  return c.codes[c.ids[(y * c.art.width + x) * 4] - 1] ?? null;
}
