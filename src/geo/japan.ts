// 일본: 47개 현을 지방 아홉으로 묶어 보여 줌 (기록에는 현만 적음). 이름은 한국 사람에게 익숙한 도시를 앞세움
type Zone = { code: string; name: string; city: string; at: [number, number]; prefs: string[] };
const z = (name: string, city: string, at: [number, number], prefs: string): Zone => {
  const list = prefs.split(" ").map((p) => `JP-${p}`);
  return { code: list.length > 1 ? `JP:${name}` : list[0], name, city, at, prefs: list };
};
/** at = 지도에서 이름이 서로 안 겹치는 자리 */
export const ZONES: Zone[] = [
  z("홋카이도", "삿포로", [142.9, 43.4], "01"),
  z("도호쿠", "센다이", [140.7, 39.2], "02 03 04 05 06 07"),
  z("간토", "도쿄", [140.2, 35.9], "08 09 10 11 12 13 14"),
  z("주부", "나고야", [137.4, 36.4], "15 16 17 18 19 20 21 22 23"),
  z("간사이", "오사카", [135.9, 34.3], "24 25 26 27 28 29 30"),
  z("주고쿠", "히로시마", [132.3, 35.2], "31 32 33 34 35"),
  z("시코쿠", "마쓰야마", [133.6, 32.9], "36 37 38 39"),
  z("규슈", "후쿠오카", [130.1, 32.2], "40 41 42 43 44 45 46"),
  z("오키나와", "오키나와", [127.9, 26.5], "47"),
];

/** 현마다 갈 만한 도시. 맨 앞이 대표. *는 룰렛에 안 나옴 (여행지로 덜 알려진 곳) */
const TOWN = "01 삿포로 오타루 하코다테 후라노|02 아오모리|03 모리오카*|04 센다이|05 아키타*|06 긴잔온천|08 미토*|09 닛코|10 구사쓰온천|11 가와고에*|12 지바*|13 도쿄|14 요코하마 가마쿠라 하코네|15 니가타|16 도야마|17 가나자와|18 후쿠이*|19 가와구치코|20 마쓰모토|21 다카야마 시라카와고|22 아타미|23 나고야|24 이세|25 오쓰*|26 교토|27 오사카|28 고베 히메지|29 나라|30 시라하마|31 돗토리|32 마쓰에|33 구라시키|34 히로시마|35 시모노세키|36 도쿠시마*|37 다카마쓰|38 마쓰야마|39 고치*|40 후쿠오카|41 사가*|42 나가사키|43 구마모토|44 벳푸 유후인|45 미야자키|46 가고시마|47 나하 이시가키";
const towns = TOWN.split("|").map((s) => s.split(" ")).map(([p, ...names]) => [`JP-${p}`, names] as const);
export const cityIn = (pref: string) => towns.find(([p]) => p === pref)?.[1][0].replace("*", "");
/** 갈 만한 도시가 있는 현만, 많이 가는 곳부터 */
export const byFame = (prefs: string[]) => { const lesser = (p: string) => Number(towns.find(([x]) => x === p)![1][0].endsWith("*")); const rank = (p: string) => TOP_JP.indexOf(p) + 1 || 99; return prefs.filter(cityIn).sort((a, b) => rank(a) - rank(b) || lesser(a) - lesser(b)); };
/** 현을 부르는 이름: 널리 알려진 도시로 (효고현 → 고베). 현 하나가 지방인 곳은 지방 이름 */
export const callPref = (pref: string) => ZONES.find((z) => z.code === pref)?.name ?? cityIn(pref.slice(0, 5)) ?? "후쿠시마"; // 도시 목록에 없는 현은 하나뿐
/** 한국에서 많이 가는 곳부터: 도쿄 오사카 교토 후쿠오카 홋카이도 오키나와 나고야 고베 요코하마 나라 벳푸 히로시마 나가사키 */
export const TOP_JP = [13, 27, 26, 40, "01", 47, 23, 28, 14, 29, 44, 34, 42].map((n) => `JP-${n}`);
export const townsIn = (pref: string) => (towns.find(([p]) => p === pref)?.[1] ?? []).map((n) => n.replace("*", ""));
/** 이름이 다 안 들어가는 현 지도에서 먼저 보일 곳인지 */
export const known = (pref: string, name: string) => (pref === "JP-13" ? /^(신주쿠|시부야|미나토|다이토|주오|지요다|스미다|고토)구$/.test(name) : townsIn(pref).includes(name.replace(/[시정촌]$/, "")));
export const zoneOf = (pref: string) => ZONES.find((z) => z.prefs.includes(pref));
/** 룰렛 칸: "JP-28/고베" */
export const SPIN_JP = towns.flatMap(([p, names]) => names.filter((n) => !n.endsWith("*")).map((n) => `${p}/${n}`));

/** 오사카부 → 오사카, 나가노현 → 나가노 (홋카이도는 그대로) */
export const shortPref = (n: string) => (n === "홋카이도" ? n : n.replace(/[현부도]$/, ""));
