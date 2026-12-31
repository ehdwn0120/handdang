// 해외 식당·명소를 한글로 찾기: 현지 이름의 소리와 한글을 소리 뼈대로 견줌. 현·성별 파일은 쓸 때 한 번만 받음 (scripts/build-jpfood.py, build-food.py)
//  자료: Overture Maps · Foursquare (CDLA-Permissive-2.0, Apache-2.0)
import { callPref, cityIn, isZone, landOf, LANDS, shortPref, zoneOf, ZONES } from "../geo/lands";
import { getRegion, prefOf, searchCities } from "../geo/regions";
import { distM, type Here } from "./here";
import type { PoiHit } from "./poi";

const KIND = ["식당", "라멘 식당", "초밥 식당", "우동·소바 식당", "고기 식당", "이자카야 식당", "카페", "빵집·베이커리", "디저트 카페", "술집", "햄버거·패스트푸드", "양식 식당", "중식 식당", "한식 식당", "해산물 식당", "카레 식당", "오코노미야키 식당", "베트남 식당", "아시아 식당", "대만 식당", "태국 식당"];

const CHO = "K K n T T r m P P S S . C C C K T P H".split(" "), JUNG = "a e a e o e o e o a e e o u o e i u u i i".split(" ");
/** 소리 뼈대: 카/가, 도/토, 츠/쓰/즈, 긴소리처럼 사람마다 다르게 적는 것을 하나로. "킨류라멘" "긴류 라면"… */
export function soundKey(s: string): string {
  let o = "", latin = "";
  const flush = () => { o += fold(latin); latin = ""; };
  for (const ch of s.normalize("NFC").toLowerCase()) {
    const n = ch.charCodeAt(0) - 0xac00;
    if (n >= 0 && n < 11172) {
      flush();
      const c = Math.floor(n / 588), v = Math.floor((n % 588) / 28), t = n % 28;
      o += (CHO[c] === "." ? "" : (c === 9 || c === 10) && v === 18 ? "C" : CHO[c]) + JUNG[v] + (t === 4 || t === 16 || t === 21 ? "N" : ""); // 쓰 = 츠
    } else if (/[a-z0-9\u00e0-\u024f\u1ea0-\u1eff]/.test(ch)) latin += ch;
    else if (/[぀-ヿ一-鿿]/.test(ch)) { flush(); o += ch; }
  }
  flush();
  return o.replace(/ou/g, "o").replace(/ei/g, "e").replace(/([aiueo])\1+/g, "$1");
}
const fold = (s: string) => s && s.replace(/đ/g, "d").normalize("NFKD").replace(/[^a-z0-9]/g, "").replace(/th/g, "t")
  .replace(/tsu/g, "Cu").replace(/tch|ts|ch|[jz]/g, "C").replace(/sh/g, "S").replace(/ph|[hfv]/g, "H").replace(/[kgqcx]/g, "K").replace(/[td]/g, "T").replace(/[bp]/g, "P").replace(/s/g, "S").replace(/l/g, "r")
  .replace(/[wy](?=[aiueo])/g, "").replace(/[mn](?![aiueo])/g, "N").replace(/([KTPSC])\1+/g, "$1");

type Row = { name: string; ko: string; says?: string[];  keys: string[]; lat: number; lng: number; kind: string; pop: number; id: string };
const files = new Map<string, Promise<Row[]>>();
// ?2: 고친 판 (일본 명소 위치, 대만 가게 늘림). 폰에 저장된 옛 파일 대신 새로 받게
const grab = (path: string) => fetch(`${import.meta.env.BASE_URL}geo/${path.replace("/", "/1/")}.json${path === "jp/spots" || path.startsWith("tw") ? "?2" : ""}`).then((r) => { if (!r.ok) throw new Error(`jp ${r.status}`); return r.json(); });
function keep(path: string, make: (j: any) => Row[]) { // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!files.has(path)) files.set(path, grab(path).then(make).catch((e) => { files.delete(path); throw e; }));
  return files.get(path)!;
}
/** 소리대로 옮기면 어색한 이름은 한국에서 부르는 대로 */
const CALL: [string, string][] = [["부루시루", "블루씰"], ["츠루톤타응", "츠루통탄"], ["스푸카레", "스프카레"]];
const hasShops = (pref: string) => landOf(pref)?.shops?.split(" ").includes(pref.slice(3)) ?? true;
const food = (pref: string) => keep(`${pref.slice(0, 2).toLowerCase()}/${pref.slice(3)}`, (j: { x: number; y: number; rows: string }) => j.rows.split("\n").map((l) => {
  const [name, says, x, y, k, pop] = l.split("|"), all = says ? says.split(";") : [], odd = CALL.find(([a]) => all[0]?.includes(a));
  if (odd) all.unshift(all[0].replace(...odd));
  return { name, ko: all[0] ?? "", says: all, keys: [...new Set([...all, ...(all.length ? [] : [name])].map(soundKey))], lng: j.x + Number(x) / 1e4, lat: j.y + Number(y) / 1e4, kind: KIND[Number(k)], pop: Number(pop), id: `${pref}:${x}:${y}:${name}` };
}));
/** 도시를 안 말하면 많이 가는 도시 다섯 곳에서 (일본은 도시마다 몇 MB라 도시를 물어봄) */
const wide = (land: string) => Promise.all(LANDS[land].top.filter(hasShops).slice(0, 5).map((p) => food(p).catch(() => []))).then((x) => x.flat());
/** 명소와 널리 알려진 식당: [이름, "별명,별명", 현지 이름, 현, 경도, 위도, 종류] */
const known = (file: "spots" | "eats", land: string) => keep(`${land.toLowerCase()}/${file}`, (j: [string, string, string, string, number, number, string][]) => j.map(([ko, also, ja, p, lng, lat, kind]) => (
  { name: ja.replace(/(?<=[぀-ヿ一-鿿]) [一-鿿]+$/, ""), ko, keys: [ko, ...also.split(",").filter(Boolean), ja].map(soundKey), lng, lat, kind: file === "spots" || /카페|디저트|베이커리/.test(kind) ? kind : `${kind} 식당`, pop: 9, id: `${land}-${p}:${ko}` })));

/** 지역 이름: 현은 그대로(오사카부), 베트남은 성 대신 도시(꽝남성 → 호이안) */
const areaName = (pref: string) => `${pref.startsWith("VN") ? callPref(pref) : getRegion(pref)?.name ?? ""}${pref.startsWith("JP") ? "" : `, ${landOf(pref)!.name}`}`;
/** 이 현의 명소 (많이 가는 곳부터). 공항과 역은 놀러 가는 곳이 아니라 뺌 */
export const spotsIn = async (pref: string) => asHits((await known("spots", pref.slice(0, 2))).filter((r) => !/공항|역/.test(r.kind)), pref);
/** 이 현에서 널리 알려진 식당·카페. 앞쪽에 같은 음식만 몰리지 않게 음식마다 하나씩 돌아가며 */
export const eatsIn = async (pref: string) => {
  const n = new Map<string, number>(), rows = (await known("eats", pref.slice(0, 2))).filter((r) => r.id.startsWith(pref)).map((r) => { const i = n.get(r.kind) ?? 0; n.set(r.kind, i + 1); return { r, i }; });
  return asHits(rows.sort((a, b) => a.i - b.i).map((x) => x.r), pref);
};
const asHits = (rows: Row[], pref: string): PoiHit[] => rows.filter((r) => r.id.startsWith(pref)).map((r) => ({
  name: r.ko, lat: r.lat, lng: r.lng, country: pref.slice(0, 2), caption: `${r.name} · ${r.kind}`,
  poi: { source: "jp", id: r.id, address: `${r.name}, ${areaName(pref)}`, category: r.kind, phone: "", url: "" },
}));

/** 가게 이름이 아니라 종류라서, 이름에 없어도 되는 말 */
const PLAIN = /^(라멘|라면|스시|초밥|우동|소바|식당|맛집|카페|커피|이자카야|야키니쿠|본점|지점|점|일본|베트남|대만|태국|가게)$/;

/** 가게 이름이 아니라 음식·종류로 찾는 말: [말, 가게 종류, 현지 이름] */
const DISH: [RegExp, RegExp | null, RegExp?][] = [
  [/^(맛집|식당|음식점|밥집|레스토랑)$/, /식당$/], [/^(카페|커피|커피숍|디저트|찻집)$/, /카페/], [/^(빵집|빵|베이커리)$/, /베이커리/], [/^(술집|바|펍|칵테일)$/, /술집|이자카야/],
  [/^이자카야$/, /이자카야/, /居酒屋|izakaya/i], [/^(라멘|초밥|우동|해산물|한식|중식|양식|고기|카레|오코노미야키)$/, null], [/^스시$/, /초밥/], [/^라면$/, /라멘/], [/^소바$/, /우동/], [/^(씨푸드|시푸드)$/, /해산물/], [/^(야키니쿠|고깃집|바비큐|스테이크)$/, /고기/], [/^(피자|파스타)$/, /양식/], [/^(햄버거|버거)$/, /햄버거/],
  [/^우육면$/, /우육면/, /牛肉[麵面]/], [/^(훠궈|샤브샤브|마라훠궈|핫팟|수끼|샤부)$/, /훠궈/, /鍋|涮|hot ?pot|shabu|lẩu|สุกี้|ชาบู/i], [/^(딤섬|샤오롱바오|소룡포|만두)$/, /딤섬|샤오롱바오/, /點心|港式|飲茶|茶樓|[湯小籠]包|餃|dim ?sum|dumpling|ติ่มซำ/i],
  [/^(버블티|밀크티|음료)$/, /버블티|밀크티/, /奶茶|鮮奶|茶飲|飲料|珍珠|黑糖|嵐|coco|清心|milk ?tea|bubble|trà sữa|ชานม/i], [/^(빙수|망고빙수|아이스크림)$/, /빙수/, /冰|雪花|shaved|ice ?cream|gelato|かき氷|kem\b|ไอศกรีม|ไอติม/i], [/^(곱창국수|면선)$/, /곱창국수/, /[麵面]線/], [/^(지파이|닭튀김|치킨)$/, /지파이|통닭/, /雞排|炸雞|鹹酥雞|鹽酥雞|fried chicken|ไก่ทอด|gà rán/i],
  [/^(루러우판|루로우판|돼지고기덮밥)$/, /루러우판/, /[滷魯]肉/], [/^(조식|아침|또우장|두유|단빙)$/, /조식|또우장/, /早[餐點]|豆漿|蛋餅/], [/^(펑리수|파인애플케이크)$/, /펑리수/, /鳳梨酥/], [/^취두부$/, /취두부/, /臭豆腐/], [/^(철판구이|철판)$/, /철판/, /鐵板|teppan/i],
  [/^(쌀국수|퍼|국수)$/, /쌀국수/, /phở|\bpho\b|ก๋วยเตี๋ยว|noodle|[麵面]館/i], [/^반미$/, /반미/, /b[áa]nh m[ìi]/i], [/^분짜$/, /분짜/, /b[úu]n ch[ảa]/i], [/^반쎄오$/, /반쎄오/, /b[áa]nh x[èe]o/i],
  [/^팟타이$/, /팟타이/, /ผัดไท|(pad|phad) ?thai/i], [/^쏨땀$/, /쏨땀/, /ส้มตำ|som ?tum|som ?tam/i], [/^(똠얌꿍|똠얌)$/, /똠얌/, /ต้มยำ|tom ?yum/i], [/^카오만까이$/, /카오만까이/, /ข้าวมันไก่|chicken rice/i], [/^카오소이$/, /카오소이/, /ข้าวซอย|khao ?soi/i],
];
/** 찾는 말이 글자 그대로 든 읽기 (幸福堂: 싱푸탕, 행복당) */
const sayOf = (r: Row, raw: string) => (r.says ?? [r.ko]).find((x) => x.replace(/\s/g, "").includes(raw));
/** 지금 보는 나라를 먼저 */
const mineFirst = (code: string | null, prefs: string[]) => [...prefs].sort((a, b) => Number(landOf(b) === landOf(code)) - Number(landOf(a) === landOf(code)));
/** 검색어 앞뒤의 도시·현 이름으로 어느 현인지 ("교토 이치란"). 없으면 지금 보는 곳 */
function prefFrom(words: string[], code: string | null): { pref: string | null; named: boolean; rest: string[]; at?: Here } {
  for (const w of words.length > 1 ? words : []) {
    const pref = mineFirst(code, ZONES.flatMap((z) => z.prefs)).find((p) => (w.length > 1 && cityIn(p) === w) || shortPref(getRegion(p)?.name ?? "") === w || getRegion(p)?.name === w);
    if (pref) return { pref, named: true, rest: words.filter((x) => x !== w) };
    const c = searchCities(w).find((x) => landOf(x.country) && x.name.replace(/시$/, "") === w.replace(/시$/, ""));
    const near = c && LANDS[c.country].zones.flatMap((z) => z.prefs).map((p) => ({ p, d: distM(c, { lng: getRegion(p)!.center[0], lat: getRegion(p)!.center[1] }) })).sort((a, b) => a.d - b.d)[0];
    if (c && near) return { pref: near.p, named: true, rest: words.filter((x) => x !== w), at: c };
  }
  const zone = code && isZone(code) ? ZONES.find((z) => z.code === code) : null;
  return { pref: zone ? zone.prefs.find((p) => cityIn(p) === zone.city)! : code && landOf(code) && code.length > 2 ? prefOf(code) : null, named: false, rest: words };
}

export type ShopFind = { hits: PoiHit[]; pref: string | null };
/** code: 지금 보는 해외 지역. near: 가까운 곳부터 보여 줄 기준점 */
export async function searchAbroad(q: string, code: string | null, near: Here | null): Promise<ShopFind> {
  const said = q.trim().split(/\s+/), land = said.length > 1 ? Object.values(LANDS).find((l) => said.includes(l.name)) : undefined; // "대만 우육면"
  if (land) { if (landOf(code) !== land) code = land.code; q = said.filter((w) => w !== land.name).join(" "); }
  let { pref, rest, at, named } = prefFrom(q.trim().split(/\s+/), code); // eslint-disable-line prefer-const
  const dish = DISH.find(([w]) => w.test(rest.at(-1) ?? ""));
  if (dish && !named && rest.length > 1) { // "시먼딩 맛집": 앞말이 명소면 그 둘레에서
    const k = soundKey(rest.slice(0, -1).join("")), spot = (await Promise.all((landOf(code) ? [landOf(code)!.code] : Object.keys(LANDS)).map((l) => known("spots", l).catch(() => [])))).flat().find((r) => r.keys.includes(k));
    if (spot) { at = spot; pref = prefOf(spot.id); named = true; rest = rest.slice(-1); }
  }
  const from = at ?? near, here = landOf(pref ?? code), every1 = (f: "spots" | "eats") => Promise.all((here ? [here.code] : Object.keys(LANDS)).map((l) => known(f, l).catch(() => []))).then((x) => x.flat()); // 어느 나라인지 모르면 모두에서
  const [sight, eats, shops] = await Promise.all([every1("spots"), every1("eats"), pref ? (hasShops(pref) ? food(pref) : []) : here && here.code !== "JP" ? wide(here.code) : []]);
  const list = [[...sight, ...eats.filter((r) => !pref || r.id.startsWith(pref))], shops]; // 어느 현인지 알면 식당은 그 현만
  const words = rest.map((w) => (w.length > 3 ? w.replace(/점$/, "") : w));
  const find = (ws: string[], rows: Row[]) => {
    const ks = ws.map(soundKey).filter(Boolean), one = ks.join(""), raw = ws.join("").toLowerCase();
    if (!one) return [];
    return rows.map((r) => {
      let s = r.ko.replace(/\s/g, "") === raw || r.name.toLowerCase() === raw ? 6 : r.name.toLowerCase().includes(raw) ? 3 : 0;
      for (const k of r.keys) s = Math.max(s, k === one ? 5 : k.startsWith(one) ? 4 : one.length > 4 && k.includes(one) ? 2 : ks.length > 1 && ks.every((x) => k.includes(x)) ? 2 : 0);
      if (!s && raw.length > 1 && sayOf(r, raw)) s = 2; // "린둥팡 우육면"의 우육면
      if (s && sayOf(r, raw)) s += .9; // 뼈대만이 아니라 글자까지 같은 것 먼저
      return { r, s };
    }).filter((x) => x.s);
  };
  const every = q.trim().split(/\s+/), sights = () => { const all = find(every, list[0]); return all.length || !named ? all : run(list[0].filter((r) => r.id.startsWith(pref!))); }; // "나라 공원"의 나라는 도시가 아니라 이름
  const kinds = (rows: Row[]) => rows.filter((r) => r.ko.includes(rest[0]) || (dish![1] ? dish![1].test(r.kind) : r.kind.includes(rest[0])) || dish![2]?.test(r.name)).map((r) => ({ r, s: eats.includes(r) ? 4 : 2 }));
  const run = (rows: Row[]) => { if (dish && rest.length === 1) { const all = kinds(rows); if (all.length) return all; } const all = find(words, rows); return all.length ? all : find(words.filter((w) => !PLAIN.test(w)), rows); };
  const far = (r: Row) => (from ? Math.min(6, Math.log2(1 + distM(from, r) / 1000) * 2) : 0);
  const rank = (x: { r: Row; s: number }) => x.s * 4 + x.r.pop * (from ? 0.1 : 0.5) - far(x.r);
  const sort = (all: { r: Row; s: number }[]) => all.sort((a, b) => rank(b) - rank(a)).map((x) => x.r).filter((r, i, l) => from || l.findIndex((x) => x.name === r.name) === i); // 거리를 모르면 같은 이름은 구별이 안 되니 하나만
  const where = (r: Row) => areaName(prefOf(r.id)).split(",")[0];
  // 자료 두 곳에 다르게 적힌 같은 가게("이치란 도톤보리점"과 "Ichiran Dotonbori")는 하나로
  const same = (a: Row, b: Row) => distM(a, b) < 150 && a.keys.some((x) => b.keys.some((y) => Math.min(x.length, y.length) > 3 && (x.startsWith(y) || y.startsWith(x))));
  const all = [...(dish && rest.length === 1 ? sort(kinds(eats.filter((r) => (at ? distM(at, r) < 8000 : !pref || r.id.startsWith(pref))))).slice(0, 12) : sort(sights()).slice(0, 3)), ...sort(run(list[1])).slice(0, 60)];
  const typed = words.join(""); // 행복당으로 찾았으면 싱푸탕이 아니라 행복당으로
  const hits = all.filter((r, i) => !all.slice(0, i).some((x) => same(x, r))).slice(0, 40).map((r): PoiHit => ({
    name: (/[가-힣]{2}/.test(typed) && r.says?.length && sayOf(r, typed)) || r.ko || r.name, lat: r.lat, lng: r.lng, country: r.id.slice(0, 2),
    caption: `${r.ko && r.ko !== r.name ? `${r.name} · ` : ""}${r.kind} · ${where(r)}${from && distM(from, r) < 30_000 ? ` · ${(distM(from, r) / 1000).toFixed(1)}km` : ""}`,
    poi: { source: "jp", id: r.id, address: `${r.ko && r.ko !== r.name ? `${r.name}, ` : ""}${areaName(prefOf(r.id))}`, /* 현지 이름은 현지에서 보여 주거나 지도에서 찾을 때 씀 */ category: r.kind, phone: "", url: "" },
  }));
  return { hits, pref };
}
/** 네이버에서 찾아볼 말: 도시를 앞에 붙임 */
export const naverUrl = (q: string, code: string | null) => {
  const { pref, rest } = prefFrom(q.trim().split(/\s+/), code), city = pref ? cityIn(pref) : zoneOf(code ?? "")?.city ?? landOf(code)?.name ?? "일본";
  return `https://search.naver.com/search.naver?query=${encodeURIComponent(`${city} ${rest.join(" ")}`)}`;
};
/** 어디에도 없는 가게를 이름만으로: 지금 보는 현(말한 도시)의 가운데에 */
export function justName(q: string, code: string | null): PoiHit | null {
  const { pref, rest, at } = prefFrom(q.trim().split(/\s+/), code);
  if (!pref) return null;
  const city = at ?? searchCities(cityIn(pref) ?? "").find((c) => c.country === pref.slice(0, 2)), [lng, lat] = city ? [city.lng, city.lat] : getRegion(pref)!.center, name = rest.join(" ");
  return { name, lat, lng, country: pref.slice(0, 2), caption: getRegion(pref)!.name, poi: { source: "mine", id: `${pref}:${name}`, address: getRegion(pref)!.name, category: "", phone: "", url: "" } };
}
