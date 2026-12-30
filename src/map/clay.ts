// 입체 점토 지도: 색 없는 3D 그림(art/map.py로 만듦)에 다녀온 만큼 색을 입혀 지도 위에 덮음
export type Clay = { key: string; at: [[number, number], [number, number], [number, number], [number, number]]; codes: string[]; far?: GeoJSON.FeatureCollection; names?: Record<string, [number, number]>; canvas: HTMLCanvasElement; art: ImageData; ids: Uint8ClampedArray; seams?: ReturnType<typeof seams>; edge?: { color: string; canvas: HTMLCanvasElement }; look?: string /* 마지막으로 입힌 색 */ };
const cache = new Map<string, Promise<Clay | null>>();

/** 이 지역의 점토 지도. 없거나 못 불러오면 null (그러면 평면 지도 그대로) */
export function loadClay(key: string): Promise<Clay | null> {
  const f = key === "KR" ? "kr" : /^KR-(\d{2})$/.exec(key)?.[1]; // 전국과 시·도 안쪽
  if (!f) return Promise.resolve(null);
  if (!cache.has(key)) cache.set(key, build(`geo/clay/${f}`, key).catch(() => { cache.delete(key); return null; }));
  return cache.get(key)!;
}

const V = "?2"; // 그림을 바꾸면 올림: 폰에 남은 옛 그림과 섞이지 않게 (2: 독도)
async function build(path: string, key: string): Promise<Clay> {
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
  const [meta, art, id] = await Promise.all([fetch(`${path}.json${V}`).then((r) => r.json()), pixels(`${path}.webp${V}`), pixels(`${path}-id.png${V}`)]);
  return { key, at: meta.at, codes: meta.codes, far: meta.far, names: meta.names, canvas: art.canvas, art: art.data, ids: id.data.data };
}

// 배포판에서는 #ffffff가 #fff로 줄어들어 있어서 둘 다 읽음
const rgb = (hex: string) => (hex.length < 6 ? [1, 2, 3].map((i) => parseInt(hex[i] + hex[i], 16)) : [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
const WARM = [0.75, 1.1, 1.5]; // 그늘을 회색 대신 따뜻한 색으로
const TOP = 240; // 그림에서 땅 윗면의 밝기

/** color(code) = 땅 색, base = 흰 받침 색, mine(code) = 우리 땅 (붙어 있으면 사이의 흰 선도 칠해 하나로 이음), unit(code) = 한 덩어리로 보일 땅 (한 시의 구들) */
export function tint(c: Clay, color: (code: string) => string, base: string, mine: (code: string) => boolean = () => false, unit: (code: string) => string = (code) => code) {
  c.look = undefined;
  const land = c.codes.map((code) => rgb(color(code)));
  const table = [rgb(base).map((v) => Uint8ClampedArray.from({ length: 256 }, (_, i) => (v * i) / 255)),
    ...land.map((col) => col.map((v, k) => Uint8ClampedArray.from({ length: 256 }, (_, i) => v * (i / TOP) ** WARM[k])))];
  const out = new ImageData(c.art.width, c.art.height), a = c.art.data, o = out.data;
  for (let i = 0; i < a.length; i += 4) {
    if (!a[i + 3]) continue;
    const t = table[c.ids[i]] ?? table[0];
    o[i] = t[0][a[i]]; o[i + 1] = t[1][a[i + 1]]; o[i + 2] = t[2][a[i + 2]]; o[i + 3] = a[i + 3];
  }
  const own = [false, ...c.codes.map(mine)], one = ["", ...c.codes.map(unit)];
  if (own.filter(Boolean).length > 1 || new Set(one).size < one.length) {
    const { at, near, far } = c.seams ??= seams(c);
    for (let k = 0; k < at.length; k++) {
      const x = near[k], y = far[k];
      if (!((own[x] && own[y]) || one[x] === one[y])) continue;
      const j = at[k] * 4, t = table[x];
      for (let z = 0; z < 3; z++) o[j + z] = t[z][225];
    }
  }
  c.canvas.getContext("2d")!.putImageData(out, 0, 0);
}

/** 붙은 두 땅 사이의 흰 선 자리와 그 양쪽 땅. 색과 상관없어서 그림마다 한 번만 찾음 */
function seams(c: Clay) {
  const w = c.art.width, h = c.art.height, a = c.art.data, max = Math.round(w / 40), at: number[] = [], near: number[] = [], far: number[] = [];
  const sew = (start: number, step: number, n: number) => {
    let from = -1; // 마지막으로 본 땅의 자리
    for (let k = 0; k < n; k++) {
      const i = start + k * step, id = c.ids[i * 4];
      if (!id) { if (a[i * 4 + 3] < 250) from = -1; continue; } // 바다를 건너서는 잇지 않음
      const gap = from < 0 ? 0 : k - from - 1, prev = from < 0 ? 0 : c.ids[(start + from * step) * 4];
      if (gap > 0 && gap <= max && prev !== id) {
        for (let g = from + 1; g < k; g++) {
          const left = g - from <= gap / 2;
          at.push(start + g * step); near.push(left ? prev : id); far.push(left ? id : prev);
        }
      }
      from = k;
    }
  };
  for (let y = 0; y < h; y++) sew(y * w, 1, w);
  for (let x = 0; x < w; x++) sew(x, w, h);
  return { at: Uint32Array.from(at), near: Uint8Array.from(near), far: Uint8Array.from(far) };
}

const merc = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
/** 그림에서 누른 자리의 지역. 둥글게 편 경계 그대로라 보이는 땅이 눌림 (받침·바다면 null) */
export function clayAt(c: Clay, lng: number, lat: number): string | null {
  const [[w, n], , [e, s]] = c.at;
  const x = Math.floor(((lng - w) / (e - w)) * c.art.width), y = Math.floor(((merc(n) - merc(lat)) / (merc(n) - merc(s))) * c.art.height);
  if (x < 0 || y < 0 || x >= c.art.width || y >= c.art.height) return null;
  return c.codes[c.ids[(y * c.art.width + x) * 4] - 1] ?? null;
}

/** 누른 화면 좌표 → 지역 */
export type ClayHit = (px: number, py: number) => string | null;
/** 둘레의 빈 바다를 잘라 이 캔버스에 크게 그림 (룰렛, 예전에 다녀온 곳) */
export function drawClay(c: Clay, to: HTMLCanvasElement): ClayHit {
  const w = c.art.width, h = c.art.height;
  let l = w, t = h, r = 0, b = 0;
  for (let y = 0; y < h; y += 3) for (let i = 0; i < w; i += 3) if (c.ids[(y * w + i) * 4]) { l = Math.min(l, i); r = Math.max(r, i); t = Math.min(t, y); b = Math.max(b, y); }
  const m = 24, W = r - l + m * 2, H = b - t + m * 2;
  if (to.width !== W || to.height !== H) { to.width = W; to.height = H; }
  const x = to.getContext("2d")!;
  x.clearRect(0, 0, W, H);
  x.drawImage(c.canvas, m - l, m - t);
  return (px, py) => {
    const q = to.getBoundingClientRect(), i = Math.floor(((px - q.left) / q.width) * W) + l - m, y = Math.floor(((py - q.top) / q.height) * H) + t - m;
    return i < 0 || y < 0 || i >= w || y >= h ? null : c.codes[c.ids[(y * w + i) * 4] - 1] ?? null;
  };
}
