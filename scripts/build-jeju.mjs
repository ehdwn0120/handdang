// 제주를 여행 구역 4개로 묶음 (제주 → 구역 → 읍면동). build-geo.mjs가 만든 public/geo 위에 덧붙임. 여러 번 실행해도 같음
// 공식 시군구(제주시·서귀포시) 파일과 코드는 그대로 둠: 정복 현황, "제주시"까지만 고른 기록에 씀
import mapshaper from "mapshaper";
import { readFile, writeFile } from "node:fs/promises";

const G = "public/geo/";
const read = async (f) => JSON.parse(await readFile(G + f, "utf8"));
const write = (f, d) => writeFile(G + f, JSON.stringify(d));

const ZONES = {
  "KR-50N": ["제주시내", "제주시내"],
  "KR-50E": ["제주 동쪽", "동쪽", "조천읍", "구좌읍", "우도면", "성산읍", "표선면"],
  "KR-50S": ["제주 남쪽", "남쪽", "남원읍"],
  "KR-50W": ["제주 서쪽", "서쪽", "애월읍", "한림읍", "한경면", "대정읍", "안덕면"],
};
const zoneOf = (f) => Object.keys(ZONES).find((z) => ZONES[z].slice(2).includes(f.properties.name)) ?? (f.properties.code.startsWith("KR-50110") ? "KR-50N" : "KR-50S");

const emd = (await Promise.all(["KR-50110", "KR-50130"].map((c) => read(`kr/emd/${c}.json`)))).flatMap((d) => d.features);
const index = await read("index.json");
const by = {};
for (const f of emd) {
  const z = zoneOf(f);
  (by[z] ??= []).push(f);
  index.regions[f.properties.code].p = z;
}
// 추자도는 멀리 떨어져 있어 구역 모양에서는 뺌 (읍면동 지도에는 있음)
const shapes = emd.filter((f) => f.properties.name !== "추자면").map((f) => ({ ...f, properties: { code: zoneOf(f) } }));
const out = await mapshaper.applyCommands(
  "-i in.json -dissolve2 code -each 'lx=Math.round(this.innerX*1e4)/1e4, ly=Math.round(this.innerY*1e4)/1e4' -o out.json format=geojson precision=0.0005",
  { "in.json": JSON.stringify({ type: "FeatureCollection", features: shapes }) },
);
const fc = JSON.parse(out["out.json"].toString());
for (const f of fc.features) {
  const { code, lx, ly } = f.properties;
  const pts = f.geometry.coordinates.flat(f.geometry.type === "Polygon" ? 1 : 2);
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  f.properties = { code, name: ZONES[code][1], parent: "KR-50", lx, ly };
  index.regions[code] = { n: ZONES[code][0], p: "KR-50", l: 2, b: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], c: [lx, ly] };
  await write(`kr/emd/${code}.json`, { type: "FeatureCollection", features: by[code] });
}
// 원래 제주 범위에는 우도가 빠져 있어 지도에서 잘림
const zs = Object.keys(ZONES).map((z) => index.regions[z].b);
index.regions["KR-50"].b = [0, 1, 2, 3].map((i) => Math[i < 2 ? "min" : "max"](...zs.map((b) => b[i])));
await write("kr/sgg/KR-50-zones.json", fc);
await write("index.json", index);
console.log("제주 구역:", fc.features.map((f) => `${f.properties.name} ${by[f.properties.code].length}`).join(", "));
