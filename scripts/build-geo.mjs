// 경계 데이터 빌드: admdongkor(한국 행정동) + Natural Earth(세계 국가)
// 결과: public/geo/**  (단계별로 쪼갠 단순화 GeoJSON) + public/geo/index.json (코드→이름/부모/bbox)
// 실행: npm run build:geo
import * as adk from "admdongkor";
import mapshaper from "mapshaper";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const OUT = path.resolve("public/geo");
const CACHE = path.resolve(".geo-cache");
await mkdir(CACHE, { recursive: true });

const NE_ADMIN0 =
  "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson";

async function cached(name, fetcher) {
  const p = path.join(CACHE, name);
  if (existsSync(p)) return JSON.parse(await readFile(p, "utf8"));
  const data = await fetcher();
  await writeFile(p, JSON.stringify(data));
  return data;
}

/** mapshaper로 단순화(토폴로지 유지) → GeoJSON 객체 */
async function simplify(fc, pct, precision) {
  const out = await mapshaper.applyCommands(
    `-i in.json -simplify ${pct} keep-shapes planar -clean -each 'lx=Math.round(this.innerX*1e4)/1e4, ly=Math.round(this.innerY*1e4)/1e4' -o out.json format=geojson precision=${precision}`,
    { "in.json": JSON.stringify(fc) },
  );
  return JSON.parse(out["out.json"].toString());
}

function bbox(geom) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  const walk = (x) => {
    if (typeof x[0] === "number") {
      if (x[0] < a) a = x[0]; if (x[0] > c) c = x[0];
      if (x[1] < b) b = x[1]; if (x[1] > d) d = x[1];
    } else x.forEach(walk);
  };
  walk(geom.coordinates);
  return [a, b, c, d].map((v) => Math.round(v * 1e4) / 1e4);
}

const write = async (rel, data) => {
  const p = path.join(OUT, rel);
  await mkdir(path.dirname(p), { recursive: true });
  await writeFile(p, JSON.stringify(data));
};

const index = {}; // code -> { n: name, p: parent, l: level, b: bbox }

// ---------- 세계 ----------
console.log("Natural Earth admin-0…");
const ne = await cached("ne_admin0.json", () => fetch(NE_ADMIN0).then((r) => r.json()));
const countries = {
  type: "FeatureCollection",
  features: ne.features
    .map((f) => {
      const p = f.properties;
      let iso = p.ISO_A2_EH && p.ISO_A2_EH !== "-99" ? p.ISO_A2_EH : p.ISO_A2;
      if (!iso || iso === "-99") iso = "X" + p.ADM0_A3; // 코드 없는 지역(북키프로스 등)
      return {
        type: "Feature",
        properties: { code: iso, name: p.NAME_KO || p.NAME },
        geometry: f.geometry,
      };
    })
    .filter((f) => f.properties.code !== "AQ"), // 남극 제외
};
const world = await simplify(countries, "12%", 0.01);
for (const f of world.features) {
  const { code, name } = f.properties;
  index[code] = { n: name, p: null, l: 0, b: bbox(f.geometry), c: [f.properties.lx, f.properties.ly] };
}
await write("world/admin0.json", world);

// ---------- 한국 ----------
const ver = adk.versions().at(-1);
console.log("admdongkor", ver);
const sido = await cached(`sido_${ver}.json`, () => adk.get(ver, "sido"));
const sgg = await cached(`sgg_${ver}.json`, () => adk.get(ver, "sgg"));
const emd = await cached(`emd_${ver}.json`, () => adk.get(ver, "emd"));

const fcOf = (features) => ({ type: "FeatureCollection", features });

// 시도
const sidoS = await simplify(
  fcOf(sido.features.map((f) => ({
    type: "Feature",
    properties: { code: `KR-${f.properties.sidocd}`, name: f.properties.sidonm },
    geometry: f.geometry,
  }))),
  "3%", 0.001,
);
for (const f of sidoS.features)
  index[f.properties.code] = { n: f.properties.name, p: "KR", l: 1, b: bbox(f.geometry), c: [f.properties.lx, f.properties.ly] };
await write("kr/sido.json", sidoS);

// 시군구 (시도별 파일)
const sggS = await simplify(
  fcOf(sgg.features.map((f) => ({
    type: "Feature",
    properties: { code: `KR-${f.properties.sggcd}`, name: f.properties.sggnm, parent: `KR-${f.properties.sidocd}` },
    geometry: f.geometry,
  }))),
  "6%", 0.0005,
);
const bySido = {};
for (const f of sggS.features) {
  const { code, name, parent } = f.properties;
  index[code] = { n: name, p: parent, l: 2, b: bbox(f.geometry), c: [f.properties.lx, f.properties.ly] };
  (bySido[parent] ??= []).push(f);
}
for (const [sidoCode, fs] of Object.entries(bySido)) await write(`kr/sgg/${sidoCode}.json`, fcOf(fs));

// 읍면동 (시군구별 파일)
const emdS = await simplify(
  fcOf(emd.features.map((f) => ({
    type: "Feature",
    properties: { code: `KR-${f.properties.emdcd}`, name: f.properties.emdnm, parent: `KR-${f.properties.sggcd}` },
    geometry: f.geometry,
  }))),
  "18%", 0.00005,
);
const bySgg = {};
for (const f of emdS.features) {
  const { code, name, parent } = f.properties;
  index[code] = { n: name, p: parent, l: 3, b: bbox(f.geometry), c: [f.properties.lx, f.properties.ly] };
  (bySgg[parent] ??= []).push(f);
}
for (const [sggCode, fs] of Object.entries(bySgg)) await write(`kr/emd/${sggCode}.json`, fcOf(fs));

await write("index.json", { version: ver, regions: index });
console.log(
  `done: ${world.features.length} countries, ${sidoS.features.length} sido, ${sggS.features.length} sgg, ${emdS.features.length} emd`,
);
