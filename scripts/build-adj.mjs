// 맞닿은 동네 표: public/geo/adj.json { 코드: [맞닿은 코드 …] } (시군구·제주 구역·읍면동, 같은 크기끼리). build-geo.mjs 끝에서 부름
// 경계선이 같은 꼭짓점을 나눠 쓰므로, 꼭짓점이 하나라도 겹치면 맞닿은 곳
import { readdir, readFile, writeFile } from "node:fs/promises";

const G = "public/geo/kr/";
const load = async (dir, ok) => (await Promise.all((await readdir(G + dir)).filter(ok).map(async (f) => JSON.parse(await readFile(`${G}${dir}/${f}`, "utf8")).features))).flat();
const adj = {};
const link = (a, b) => { (adj[a] ??= new Set()).add(b); (adj[b] ??= new Set()).add(a); };
function touch(features) {
  const own = new Map();
  for (const { properties: { code }, geometry: g } of features) {
    for (const p of g.coordinates.flat(g.type === "Polygon" ? 1 : 2)) {
      const k = p.join();
      if (!own.has(k)) own.set(k, new Set());
      own.get(k).add(code);
    }
  }
  for (const s of own.values()) for (const a of s) for (const b of s) if (a !== b) link(a, b);
}
touch(await load("sgg", (f) => !f.includes("zones")));
touch(await load("sgg", (f) => f.includes("zones")));
touch(await load("emd", (f) => !/KR-50\d/.test(f))); // 제주는 구역 파일로 (시 파일과 겹침)

// 다리로 이어진 섬
for (const [a, b] of [
  ["KR-48310", "KR-48220"], // 거제–통영
  ["KR-48840", "KR-48850"], ["KR-48840", "KR-48240"], // 남해–하동·사천
  ["KR-12850", "KR-12790"], // 완도–해남
  ["KR-12860", "KR-12790"], // 진도–해남
  ["KR-28155", "KR-28275"], ["KR-28155", "KR-28185"], // 영종–서해구·연수구
]) link(a, b);

await writeFile("public/geo/adj.json", JSON.stringify(Object.fromEntries(Object.keys(adj).sort().map((k) => [k, [...adj[k]].sort()]))));
console.log("맞닿은 동네:", Object.keys(adj).length);
