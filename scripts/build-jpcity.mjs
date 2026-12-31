// 일본 시·구·정·촌 경계: node scripts/build-jpcity.mjs  (그다음 python3 scripts/build-japan.py 로 지방 경계선)
//  자료: 국토교통성 국토수치정보(행정구역, 2021)를 스마트뉴스 미디어연구소가 가볍게 만든 것. 이름은 scripts/jp-cities.txt (위키데이터)
//  결과: public/geo/jp/m1/<현>.json (구로 나뉜 시는 한 덩어리), 그 시들의 구 <현>-gu.json, 같은 선에서 뽑은 현 경계 world/a1/JP.json, index.json 에 이름. 자료를 바꾸면 폴더 번호(m1)를 올림
import mapshaper from "mapshaper";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const SRC = "https://raw.githubusercontent.com/smartnews-smri/japan-topography/main/data/municipality/topojson/s0010/N03-21_210101.json";
const names = new Map((await readFile("scripts/jp-cities.txt", "utf8")).trim().split("\n").map((l) => { const [ko] = l.split("|"); return [ko.slice(0, 5), ko.slice(6)]; }));
// 하마마쓰는 2024년에 일곱 구를 셋으로 합침 (옛 기타구의 미카타하라만 주오구로 갔지만 경계 자료가 없어 하마나구에 둠)
const MOVED = { 22131: "22138", 22132: "22138", 22133: "22138", 22134: "22138", 22135: "22139", 22136: "22139", 22137: "22140" };
const raw = await (await fetch(SRC)).json(), layer = Object.values(raw.objects)[0];
layer.geometries = layer.geometries.filter((g) => g.type).map((g) => { const c = g.properties.N03_007; return { ...g, properties: { id: MOVED[c] ?? c } }; }).filter((g) => names.has(g.properties.id));

const run = async (cmd, input) => JSON.parse((await mapshaper.applyCommands(`-i in.json ${cmd} -o out.json format=geojson`, { "in.json": JSON.stringify(input) }))["out.json"].toString());
const AT = "-each 'lx=Math.round(this.innerX*1e4)/1e4, ly=Math.round(this.innerY*1e4)/1e4'";
const cities = await run(`-clean -dissolve id -filter-islands min-area=0.1km2 ${AT}`, raw);
/** 구가 든 시: "오사카시 기타구" → "오사카시" */
const bigOf = (id) => names.get(id).match(/^(\S+시) /)?.[1];
for (const g of layer.geometries) g.properties.big = bigOf(g.properties.id) ? `${g.properties.id.slice(0, 2)}:${bigOf(g.properties.id)}` : "";
const bigs = await run(`-clean -filter 'big != ""' -dissolve big -filter-islands min-area=0.1km2 ${AT}`, raw);
const round = (x) => (typeof x === "number" ? Math.round(x * 1e4) / 1e4 : x.map(round));
const box = (geom) => { const p = geom.coordinates.flat(geom.type === "Polygon" ? 1 : 2); return [Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1]))]; };

const index = JSON.parse(await readFile("public/geo/index.json", "utf8")), R = index.regions, by = {};
for (const c of Object.keys(R)) if (/^JP-\d{5}$/.test(c)) delete R[c];
for (const f of cities.features) {
  const { id, lx, ly } = f.properties, code = `JP-${id}`, pref = code.slice(0, 5);
  f.geometry.coordinates = round(f.geometry.coordinates);
  // 독도가 일본 자료에 들어오면 만들지 않음
  if (f.geometry.coordinates.flat(Infinity).some((v, i, all) => i % 2 === 0 && v > 131.7 && v < 132 && all[i + 1] > 37.1 && all[i + 1] < 37.4)) throw new Error("독도가 들어 있음");
  R[code] = { n: names.get(id), p: pref, l: 2, b: box(f.geometry), c: [lx, ly] };
  f.properties = { code, name: names.get(id), lx, ly };
  (by[pref + (bigOf(id) ? "-gu" : "")] ??= []).push(f);
}
for (const f of bigs.features) {
  const { big, lx, ly } = f.properties, [p, name] = big.split(":");
  f.geometry.coordinates = round(f.geometry.coordinates);
  f.properties = { code: `JP-${big}`, name, lx, ly };
  (by[`JP-${p}`] ??= []).push(f);
}
if (cities.features.length !== names.size) throw new Error(`이름 ${names.size}, 땅 ${cities.features.length}`);
await mkdir("public/geo/jp/m1", { recursive: true });
for (const [p, features] of Object.entries(by)) await writeFile(`public/geo/jp/m1/${p.slice(3)}.json`, JSON.stringify({ type: "FeatureCollection", features }));

// 현: 시·구 경계를 합친 뒤 더 단순하게. 이름 자리와 화면 범위는 전과 같게 index 의 것을 씀
const prefs = await run("-clean -each 'p=id.slice(0,2)' -dissolve p -simplify interval=350 planar keep-shapes -clean -filter-islands min-area=6km2", raw);
const JP = "public/geo/world/a1/JP.json";
await writeFile(JP, JSON.stringify({ type: "FeatureCollection", features: prefs.features.map((f) => { const code = `JP-${f.properties.p}`, r = R[code]; return { type: "Feature", properties: { code, name: r.n, parent: "JP", lx: r.c[0], ly: r.c[1] }, geometry: { ...f.geometry, coordinates: round(f.geometry.coordinates) } }; }) }));
await writeFile("public/geo/index.json", JSON.stringify(index));
console.log(cities.features.length, "곳");
