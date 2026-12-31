// 자랑 이미지 둘: 우리 땅 지도 한 장, 시·도 완전 정복 증명서
import { computeVisits, type TripFull } from "../data/repo";
import { countOf, type Land } from "../geo/lands";
import { childLayerUrl, childrenOf, cityOf, getRegion, loadGeo, shapeUrl, shortSido } from "../geo/regions";
import { allSgg, firstVisits, landPct, totalSgg } from "../lib/stats";
import { prefsOf } from "../lib/play";
import { fmtDate } from "../lib/store";
import { outline } from "../ui/RegionShape";
import { F, H, J, P, paper, rr, toPng, W } from "./Share";

const picture = async (src: string) => { const i = new Image(); i.src = src; await i.decode(); return i; };
/** 폭을 넘으면 글자를 줄임 */
const fit = (x: CanvasRenderingContext2D, t: string, font: (px: number) => string, px: number, max: number) => {
  do x.font = font(px); while (x.measureText(t).width > max && (px -= 4) > 28);
};
/** Jua는 글자마다 파일이 나뉘어 있어, 그릴 글을 그대로 넘겨야 다 받아짐 */
const fonts = (t: string) => Promise.all([document.fonts.load(J(100), t), document.fonts.load(F(600, 34), "가0")]);
// 이미지는 늘 밝은 색으로 (받는 사람 폰의 어두운 화면과 상관없이)
const INK = "#2b3a4a", INK2 = "#566573", SEA = "#cfe8f6", STEP = ["#eff4f4", "#a8e6d2", "#7fd9bd", "#4dbf9f", "#1d9a80"];

export async function drawLand(trips: TripFull[], team: string, land?: Land): Promise<Blob> {
  const jp = land?.code === "JP";
  await fonts(`${team}의 ${land?.name ?? ""} 땅한땅0123456789.%`);
  const visits = computeVisits(trips), got = land ? prefsOf(trips, land.code).size : firstVisits(trips).size;
  const lands = land ? (await loadGeo(childLayerUrl(land.code)!)).features : (await Promise.all(childrenOf("KR").map((s) => loadGeo(shapeUrl(childrenOf(s.code).find((c) => /^KR-\d{5}$/.test(c.code))!.code)!)))).flatMap((g) => g.features);
  const cat = await picture("./art/pose/pair.webp");
  const [cv, x] = paper();
  x.fillStyle = SEA; x.fillRect(0, 0, W, H);
  // 지도: 울릉도는 가까이 당겨 그림
  const S = 169, K = 0.81, M = 47, my = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * (180 / Math.PI);
  // 일본: 오키나와는 가까이 당겨 크게 그림
  const [w, s, e, n] = getRegion(land?.code ?? "KR")!.bbox, U = Math.min(640 / (e - w), 930 / (my(n) - my(s))); // 그 밖의 나라: 왼쪽 글 아래에 꽉 차게
  const at = land && !jp ? ([lng, lat]: number[]) => [W / 2 - 40 + (lng - (w + e) / 2) * U, 350 + (my(n) - my(lat)) * U] : jp ? ([lng, lat]: number[]) => (lat < 30 ? [640 + (lng - 127.95) * M * 2.6, 1180 - (lat - 26.5) * M * 2.9] : [(lng - 128.6) * M + 130, (my(45.7) - my(lat)) * M + 340])
    : ([lng, lat]: number[]) => [(lng - (lng > 130.5 ? 0.95 : 0) - 125.05) * K * S + 142, (38.72 - lat) * S + 334];
  x.lineJoin = "round";
  const paint = (f: GeoJSON.Feature) => {
    const g = f.geometry as GeoJSON.Polygon | GeoJSON.MultiPolygon;
    x.beginPath();
    for (const poly of g.type === "Polygon" ? [g.coordinates] : g.coordinates) if (!jp || poly[0][0][1] > 30 || (poly[0][0][0] > 127 && poly[0][0][1] < 27)) for (const ring of poly) { ring.forEach((p, i) => { const [a, b] = at(p); if (i) x.lineTo(a, b); else x.moveTo(a, b); }); x.closePath(); }
  };
  x.strokeStyle = "#a9cde2"; x.lineWidth = 9; x.save(); x.translate(0, 8); lands.forEach((f) => { paint(f); x.stroke(); }); x.restore();
  x.strokeStyle = "#fff"; x.lineWidth = 9; lands.forEach((f) => { paint(f); x.stroke(); });
  x.lineWidth = 1.6;
  for (const f of lands) { const n = visits.get(land ? f.properties!.code : cityOf(f.properties!.code))?.visits ?? 0; paint(f); x.fillStyle = STEP[n > 4 ? 4 : n > 2 ? 3 : n]; x.fill(); x.stroke(); }
  // 글자
  x.fillStyle = INK; const name = `${team}의 ${land ? `${land.name} ` : ""}땅`; fit(x, name, J, 68, W - P * 2); x.fillText(name, P, 128);
  x.fillStyle = "#1d7561"; x.font = J(150); const pct = land ? ((got / countOf(land)) * 100).toFixed(1) : landPct(got); x.fillText(pct, P - 4, 268);
  const pw = x.measureText(pct).width; x.font = J(72); x.fillText("%", P + pw + 6, 268);
  x.fillStyle = INK2; x.font = F(600, 34); x.fillText(`${land ? `${land.name} ${countOf(land)}` : `전국 ${totalSgg()}`}곳 가운데 ${got}곳을 칠했어요`, P, 326);
  x.drawImage(cat, W - 330, H - 366, 270, 270);
  x.textAlign = "right"; x.fillStyle = INK2; x.font = J(38); x.fillText("한땅한땅", W - P, H - 58);
  return toPng(cv);
}

export async function drawCert(sido: string, trips: TripFull[], team: string): Promise<Blob> {
  const r = getRegion(sido)!;
  await fonts(`${team}${r.name}완전 정복 증명서한땅`);
  const set = [...(allSgg().get(sido) ?? [])], fv = firstVisits(trips);
  const days = set.map((k) => fv.get(k)), last = days.every(Boolean) ? (days as string[]).sort().at(-1)! : null; // 날짜를 모르는 땅이 있으면 날짜는 적지 않음
  const shape = (await loadGeo(shapeUrl(sido)!)).features.find((f) => f.properties?.code === sido);
  const cat = await picture("./art/pose/party.webp");
  const [cv, x] = paper(), c = W / 2;
  x.fillStyle = "#dcf4ec"; x.fillRect(0, 0, W, H);
  x.fillStyle = "#fffdf8"; rr(x, 44, 44, W - 88, H - 88, 48); x.fill();
  x.strokeStyle = "#4dbf9f"; x.lineWidth = 5; rr(x, 66, 66, W - 132, H - 132, 34); x.stroke();
  x.lineWidth = 2; rr(x, 80, 80, W - 160, H - 160, 26); x.stroke();
  x.textAlign = "center";
  x.fillStyle = "#1d7561"; x.font = J(46); x.fillText("완전 정복 증명서", c, 190);
  x.fillStyle = INK; fit(x, r.name, J, 104, W - 240); x.fillText(r.name, c, 312);
  if (shape) {
    const path = new Path2D(outline(shape.geometry));
    x.save(); x.translate(c - 240, 372); x.scale(1.6, 1.6); x.lineJoin = "round";
    x.save(); x.translate(0, 8); x.strokeStyle = "#cfe3dc"; x.lineWidth = 12; x.stroke(path); x.restore();
    x.strokeStyle = "#fff"; x.lineWidth = 12; x.stroke(path); x.fillStyle = "#7fd9bd"; x.fill(path); x.restore();
  }
  x.drawImage(cat, c - 130, 520, 260, 260);
  x.fillStyle = INK; fit(x, team, J, 56, W - 260); x.fillText(team, c, 960);
  x.font = F(600, 36); x.fillStyle = INK2;
  x.fillText(`${shortSido(r.name)}의 시군구 ${set.length}곳에 모두 깃발을 꽂아`, c, 1026);
  x.fillText("이 증명서를 드립니다", c, 1078);
  if (last) { x.font = F(600, 32); x.fillText(fmtDate(last), c, 1162); }
  x.fillStyle = "#1d7561"; x.font = J(40); x.fillText("한땅한땅", c, 1232);
  // 도장
  x.save(); x.translate(W - 232, 1150); x.rotate(-0.22);
  x.strokeStyle = "#e2574a"; x.fillStyle = "#e2574a"; x.lineWidth = 7;
  x.beginPath(); x.arc(0, 0, 82, 0, 7); x.stroke(); x.lineWidth = 2.5; x.beginPath(); x.arc(0, 0, 70, 0, 7); x.stroke();
  x.font = J(46); x.fillText("완전", 0, -6); x.fillText("정복", 0, 44); x.restore();
  return toPng(cv);
}
