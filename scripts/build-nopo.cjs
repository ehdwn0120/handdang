// 백년가게 목록 → public/nopo.json
// 원본: 공공데이터포털 '소상공인시장진흥공단_전국 백년가게 지정리스트 현황 정보' CSV (cp949 → utf-8로 바꿔서 넣기)
// 사용: node scripts/build-nopo.cjs 백년가게.csv
// 출력: [{ n: 이름, a: 주소, r: [시군구 코드…] }] — 시군구를 못 찾으면 시도 코드
const fs = require("fs");
const idx = JSON.parse(fs.readFileSync("public/geo/index.json", "utf8"));
const regions = idx.regions ?? idx;

const SIDO = {
  서울: "KR-11", 서울시: "KR-11", 서울특별시: "KR-11", 부산: "KR-26", 부산광역시: "KR-26", 대구: "KR-27", 대구광역시: "KR-27",
  인천: "KR-28", 인천광역시: "KR-28", 광주: "KR-12", 광주광역시: "KR-12", 전남: "KR-12", 전라남도: "KR-12", 전남광주통합특별시: "KR-12",
  대전: "KR-30", 대전광역시: "KR-30", 울산: "KR-31", 울산광역시: "KR-31", 세종: "KR-36", 세종특별자치시: "KR-36",
  경기: "KR-41", 경기도: "KR-41", 충북: "KR-43", 충청북도: "KR-43", 청주시: "KR-43", 충남: "KR-44", 충청남도: "KR-44",
  경북: "KR-47", 경상북도: "KR-47", 경남: "KR-48", 경상남도: "KR-48", 제주: "KR-50", 제주특별자치도: "KR-50",
  강원: "KR-51", 강원도: "KR-51", 강원특별자치도: "KR-51", 전북: "KR-52", 전라북도: "KR-52", 전북특별자치도: "KR-52",
};
const kids = (p) => Object.entries(regions).filter(([, r]) => r.p === p).map(([c, r]) => [c, r.n]);

const lines = fs.readFileSync(process.argv[2], "utf8").trim().split(/\r?\n/).slice(1);
const out = [];
let miss = 0;
for (const line of lines) {
  const [, n, ...rest] = line.split(",");
  const a = rest.slice(0, -1).join(",").replace(/^"|"$/g, "").replace(/\s+/g, " ").trim();
  const t = a.split(" ");
  const sido = SIDO[t[0]];
  if (!sido) { miss++; continue; }
  // '청주시 …'처럼 시도가 빠진 주소
  const s = t[0] === "청주시" ? ["", ...t] : t;
  const ch = kids(sido);
  const two = ch.filter(([, nm]) => nm === s[1] + (s[2] ?? "") || nm === `${s[1]}시${s[2] ?? ""}`);
  const one = two.length ? two : ch.filter(([, nm]) => nm === s[1]);
  const pre = one.length ? one : ch.filter(([, nm]) => nm.startsWith(s[1]));
  if (!pre.length) miss++;
  out.push({ n: n.trim(), a, r: pre.length ? pre.map(([c]) => c) : [sido] });
}
fs.writeFileSync("public/nopo.json", JSON.stringify(out));
console.log(`백년가게 ${out.length}곳 (시군구 못 찾음 ${miss})`);
