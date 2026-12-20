/** 국기 한 장을 나라 모양으로 오려서 지도 이미지로 (나라마다 한 번 만들고 기억) */
type Shape = { url: string; coordinates: [[number, number], [number, number], [number, number], [number, number]] };
const cache = new Map<string, Promise<Shape | null>>();

const merc = ([x, y]: number[]) => [(x + 180) / 360, (1 - Math.log(Math.tan(Math.PI / 4 + (y * Math.PI) / 360)) / Math.PI) / 2];
const unmerc = ([u, v]: number[]): [number, number] => [u * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - 2 * v))) * 180) / Math.PI];

function ringArea(r: number[][]) {
  let a = 0;
  for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1];
  return Math.abs(a / 2);
}
function bboxOf(pts: number[][]) {
  return pts.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]);
}
function loadImg(src: string) {
  return new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
}

/** 가운데 원이 핵심인 국기 (원 지름 / 국기 높이) — 땅 안에 원이 온전히 들어가게 */
const DISC: Record<string, number> = { JP: 0.6, BD: 0.6, PW: 0.6 };

/** at: 땅 한가운데 점(라벨 위치) */
export function flagShape(iso: string, geom: GeoJSON.Geometry, stroke: string, at: [number, number] | null): Promise<Shape | null> {
  const key = iso + stroke;
  if (!cache.has(key)) cache.set(key, build(iso, geom, stroke, at).catch(() => null));
  return cache.get(key)!;
}

/** 점에서 가장 가까운 해안선까지 거리 (메르카토르 단위) */
function edgeDist(pt: number[], rings: number[][][]) {
  let d = Infinity;
  for (const r of rings) for (let i = 0; i < r.length - 1; i++) {
    const [ax, ay] = r[i], [bx, by] = r[i + 1];
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, ((pt[0] - ax) * dx + (pt[1] - ay) * dy) / L)) : 0;
    d = Math.min(d, Math.hypot(pt[0] - ax - t * dx, pt[1] - ay - t * dy));
  }
  return d;
}

async function build(iso: string, geom: GeoJSON.Geometry, stroke: string, at: [number, number] | null): Promise<Shape | null> {
  let polys: number[][][][] = geom.type === "Polygon" ? [geom.coordinates] : geom.type === "MultiPolygon" ? geom.coordinates : [];
  if (!polys.length) return null;
  // 본토 기준. 멀리 떨어진 땅(알래스카·하와이, 날짜변경선 너머 등)은 그림에서 빼고 아래 단색 칠로 둠
  const main = polys.reduce((a, b) => (ringArea(b[0]) > ringArea(a[0]) ? b : a));
  const mb = bboxOf(main[0]);
  const W = mb[2] - mb[0], H = mb[3] - mb[1];
  polys = polys.filter((p) => p[0].every(([x, y]) => x > mb[0] - W * 0.6 && x < mb[2] + W * 0.6 && y > mb[1] - H * 0.6 && y < mb[3] + H * 0.6));
  const [u0, v0, u1, v1] = bboxOf(polys.flat(2).map(merc));
  const S = 1024 / Math.max(u1 - u0, v1 - v0);
  const cw = Math.max(8, Math.ceil((u1 - u0) * S)), ch = Math.max(8, Math.ceil((v1 - v0) * S));
  const fl = await loadImg(`flags/${iso}.png`);

  const cv = document.createElement("canvas");
  cv.width = cw; cv.height = ch;
  const g = cv.getContext("2d")!;
  g.beginPath();
  for (const p of polys) for (const ring of p) ring.forEach((q, i) => {
    const [u, v] = merc(q);
    const x = (u - u0) * S, y = (v - v0) * S;
    if (i) g.lineTo(x, y); else g.moveTo(x, y);
  });
  g.save();
  g.clip("evenodd");
  // 바탕은 국기 가장자리 색, 국기 전체는 본토 한가운데에 (일장기 원·태극이 땅 위에 오게)
  const t = document.createElement("canvas");
  t.width = fl.width; t.height = fl.height;
  const tg = t.getContext("2d")!;
  tg.drawImage(fl, 0, 0);
  const px = tg.getImageData(1, 1, 1, 1).data;
  g.fillStyle = `rgb(${px[0]},${px[1]},${px[2]})`;
  g.fillRect(0, 0, cw, ch);
  const [mu0, mv0] = merc([mb[0], mb[3]]), [mu1, mv1] = merc([mb[2], mb[1]]);
  const bw = (mu1 - mu0) * S, bh = (mv1 - mv0) * S;
  // 국기 가운데를 땅 한가운데(라벨 점)에, 없으면 본토 범위 가운데에
  const c = at ? merc(at) : [(mu0 + mu1) / 2, (mv0 + mv1) / 2];
  const cx = (c[0] - u0) * S, cy = (c[1] - v0) * S;
  let k = Math.min(bw / fl.width, bh / fl.height) * 1.1;
  if (DISC[iso] && at) {
    // 원 지름 ≈ 그 자리 땅 폭의 1.6배까지만 (좁은 섬에 원이 띠처럼 잘리지 않게)
    const r = edgeDist(merc(at), main.map((ring) => ring.map(merc))) * S;
    k = Math.min(k, (r * 2 * 1.6) / (DISC[iso] * fl.height));
  }
  g.drawImage(fl, cx - (fl.width * k) / 2, cy - (fl.height * k) / 2, fl.width * k, fl.height * k);
  g.restore();
  g.strokeStyle = stroke;
  g.lineWidth = Math.max(2, cw / 260);
  g.stroke();

  const tl = unmerc([u0, v0]), br = unmerc([u1, v1]);
  const blob: Blob = await new Promise((r) => cv.toBlob((b) => r(b!), "image/png"));
  return { url: URL.createObjectURL(blob), coordinates: [tl, [br[0], tl[1]], br, [tl[0], br[1]]] };
}
