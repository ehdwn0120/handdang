// 안까지 나눠 보여 주는 해외 나라: 현(일본)·성(베트남)을 익숙한 지방으로 묶음 (기록에는 현·성만 적음). 이름은 한국 사람에게 익숙한 도시를 앞세움
//  나라를 더할 때: 여기에 한 칸 + scripts/build-land.py, build-spots.py, build-eats.py
type Zone = { code: string; name: string; city: string; at: [number, number]; prefs: string[] };
export type Land = {
  code: string; name: string;
  unit: string; // 현, 성
  zone: string; // 지방, 지역
  zones: Zone[];
  towns: Map<string, string[]>; // 갈 만한 도시. 맨 앞이 대표. *는 룰렛에 안 나옴 (여행지로 덜 알려진 곳)
  top: string[]; // 한국에서 많이 가는 곳부터
  eats: string[]; // 네이버에서 찾아볼 음식
  shops?: string; // 가게 목록이 있는 곳 (없으면 모두)
  rail: boolean; // 전철·버스로 다니기 좋은 나라
};
/** [이름, 도시, 이름 자리(지도에서 서로 안 겹치게), 현·성] */
const land = (code: string, x: Omit<Land, "code" | "zones" | "towns" | "top"> & { zones: [string, string, [number, number], string][]; towns: string; top: string }): Land => ({
  ...x, code,
  zones: x.zones.map(([name, city, at, prefs]) => { const list = prefs.split(" ").map((p) => `${code}-${p}`); return { code: list.length > 1 ? `${code}:${name}` : list[0], name, city, at, prefs: list }; }),
  towns: new Map(x.towns.split("|").map((s) => s.split(" ")).map(([p, ...names]) => [`${code}-${p}`, names])),
  top: x.top.split(" ").map((p) => `${code}-${p}`),
});

export const LANDS: Record<string, Land> = {
  JP: land("JP", {
    name: "일본", unit: "현", zone: "지방", eats: ["라멘", "초밥", "이자카야"], rail: true,
    zones: [
      ["홋카이도", "삿포로", [142.9, 43.4], "01"],
      ["도호쿠", "센다이", [140.7, 39.2], "02 03 04 05 06 07"],
      ["간토", "도쿄", [140.2, 35.9], "08 09 10 11 12 13 14"],
      ["주부", "나고야", [137.4, 36.4], "15 16 17 18 19 20 21 22 23"],
      ["간사이", "오사카", [135.9, 34.3], "24 25 26 27 28 29 30"],
      ["주고쿠", "히로시마", [132.3, 35.2], "31 32 33 34 35"],
      ["시코쿠", "마쓰야마", [133.6, 32.9], "36 37 38 39"],
      ["규슈", "후쿠오카", [130.1, 32.2], "40 41 42 43 44 45 46"],
      ["오키나와", "오키나와", [127.9, 26.5], "47"],
    ],
    towns: "01 삿포로 오타루 하코다테 후라노|02 아오모리|03 모리오카*|04 센다이|05 아키타*|06 긴잔온천|08 미토*|09 닛코|10 구사쓰온천|11 가와고에*|12 지바*|13 도쿄|14 요코하마 가마쿠라 하코네|15 니가타|16 도야마|17 가나자와|18 후쿠이*|19 가와구치코|20 마쓰모토|21 다카야마 시라카와고|22 아타미|23 나고야|24 이세|25 오쓰*|26 교토|27 오사카|28 고베 히메지|29 나라|30 시라하마|31 돗토리|32 마쓰에|33 구라시키|34 히로시마|35 시모노세키|36 도쿠시마*|37 다카마쓰|38 마쓰야마|39 고치*|40 후쿠오카|41 사가*|42 나가사키|43 구마모토|44 벳푸 유후인|45 미야자키|46 가고시마|47 나하 이시가키",
    top: "13 27 26 40 01 47 23 28 14 29 44 34 42",
  }),
  // 2025년 7월에 성이 34곳으로 합쳐졌지만, 달랏과 무이네가 한 땅이 되는 등 여행 지도로는 맞지 않아 그전 63곳으로
  VN: land("VN", {
    rail: false, name: "베트남", unit: "성", zone: "지역", eats: ["쌀국수", "반미", "해산물"], shops: "HN 13 02 18 26 DN 27 31 34 35 39 40 41 43 47 49 57 66 SG CT",
    zones: [
      ["북부 산악", "사파", [104.3, 22.2], "02 01 71 05 06 14 03 07 04 53 09 69 68 54"],
      ["하노이 근교", "하노이", [105.6, 20.85], "HN 18 56 61 63 66 67 20 70"],
      ["하롱만", "하롱", [107.5, 21.25], "13 HP"],
      ["북중부", "퐁냐", [105.7, 18.4], "24 21 22 23 25"],
      ["중부", "다낭", [107.8, 15.75], "DN 27 26 29"],
      ["중부 고원", "달랏", [108.1, 13.5], "35 72 33 30 28"],
      ["남부 해안", "나트랑", [109.1, 12.05], "34 40 31 32 36"],
      ["호치민 근교", "호치민", [106.7, 11.3], "SG 43 39 57 58 37"],
      ["메콩강", "껀터", [105.7, 9.6], "CT 41 46 50 51 49 45 44 73 52 55 59"],
      ["푸꾸옥", "푸꾸옥", [104, 10.35], "47"],
    ],
    towns: "HN 하노이|HP 하이퐁*|13 하롱 깟바|18 닌빈|02 사파|01 라이쩌우*|71 디엔비엔푸*|05 목쩌우*|06 옌바이*|14 마이쩌우*|03 하장*|07 뚜옌꽝*|04 까오방*|53 박깐*|09 랑선*|69 타이응우옌*|68 비엣찌*|54 박장*|56 박닌*|61 하이즈엉*|63 푸리*|66 흥옌*|67 남딘*|20 타이빈*|70 빈옌*|21 타인호아*|22 응에안*|23 하띤*|24 퐁냐|25 동하*|26 후에|DN 다낭|27 호이안|29 꽝응아이*|31 꾸이년|32 뚜이호아*|34 나트랑|36 판랑*|40 무이네|35 달랏|72 자응이아*|33 부온마투옷*|30 쁠래이꾸*|28 꼰뚬*|SG 호치민|43 붕따우|39 비엔호아*|57 투저우못*|58 동쏘아이*|37 떠이닌*|CT 껀터|41 떤안*|46 미토*|50 벤째*|51 짜빈*|49 빈롱*|45 까올라인*|44 쩌우독*|73 비타인*|52 속짱*|55 박리에우*|59 까마우*|47 푸꾸옥",
    top: "DN 34 HN 47 SG 27 35 13 26 02 40 18 31",
  }),
  TW: land("TW", {
    rail: true, name: "대만", unit: "현·시", zone: "지역", eats: ["우육면", "샤오롱바오", "훠궈"],
    zones: [
      ["북부", "타이베이", [121.35, 25], "TPE TPQ KEE TAO HSZ HSQ"],
      ["이란", "이란", [121.65, 24.55], "ILA"],
      ["중부", "타이중", [120.8, 24.1], "TXG NAN MIA CHA YUN"],
      ["남서부", "타이난", [120.4, 23.3], "TNN CYI CYQ"],
      ["남부", "가오슝", [120.65, 22.75], "KHH PIF"],
      ["동부", "화롄", [121.35, 23.6], "HUA TTT"],
      ["펑후", "펑후", [119.6, 23.57], "PEN"],
      ["진먼", "진먼", [118.37, 24.45], "KIN"],
    ],
    towns: "TPE 타이베이|TPQ 지우펀 단수이 예류 스펀|KEE 지룽|TAO 타오위안*|HSZ 신주*|HSQ 네이완*|ILA 이란 자오시|MIA 먀오리*|TXG 타이중|NAN 르웨탄|CHA 장화*|YUN 더우류*|CYI 자이|CYQ 아리산|TNN 타이난|KHH 가오슝|PIF 컨딩|HUA 화롄|TTT 타이둥|PEN 펑후|KIN 진먼",
    top: "TPE TPQ KHH TXG TNN HUA NAN CYQ PIF ILA KEE TTT PEN",
  }),
};
/** 이 지역이 든 나라 (안까지 나눠 둔 나라만) */
export const landOf = (code: string | null | undefined): Land | undefined => (code ? LANDS[code.slice(0, 2)] : undefined);
/** 지역이 든 현: 오사카시 기타구 → 오사카부, 가게 번호 "TW-TPE:12:3:이름" → TW-TPE. 지방(JP:간사이)이나 나라 전체는 그대로 */
export const prefOf = (code: string) => (!landOf(code) || code[2] !== "-" ? code : code.startsWith("JP") ? code.slice(0, 5) : code.split(":")[0]);
export const countOf = (l: Land) => l.zones.reduce((n, z) => n + z.prefs.length, 0);
export const isLand = (code: string | null | undefined) => !!code && code in LANDS;
export const ZONES = Object.values(LANDS).flatMap((l) => l.zones);
export const zoneOf = (pref: string) => ZONES.find((z) => z.prefs.includes(pref));
/** 지방 코드인지: "JP:간사이" (수원시는 "KR-41:수원시") */
export const isZone = (code: string) => /^[A-Z]{2}:/.test(code);

const names = (pref: string) => landOf(pref)?.towns.get(pref) ?? [];
export const cityIn = (pref: string): string | undefined => names(pref)[0]?.replace("*", "");
export const townsIn = (pref: string) => names(pref).map((n) => n.replace("*", ""));
/** 갈 만한 도시가 있는 현만, 많이 가는 곳부터 */
export const byFame = (prefs: string[]) => { const lesser = (p: string) => Number(names(p)[0].endsWith("*")); const rank = (p: string) => landOf(p)!.top.indexOf(p) + 1 || 99; return prefs.filter(cityIn).sort((a, b) => rank(a) - rank(b) || lesser(a) - lesser(b)); };
/** 현을 부르는 이름: 널리 알려진 도시로 (효고현 → 고베). 현 하나가 지방인 곳은 지방 이름 */
export const callPref = (pref: string) => ZONES.find((z) => z.code === pref)?.name ?? cityIn(prefOf(pref)) ?? "후쿠시마"; // 도시 목록에 없는 현은 하나뿐
/** 이름이 다 안 들어가는 현 지도에서 먼저 보일 곳인지 */
export const known = (pref: string, name: string) => (pref === "JP-13" ? /^(신주쿠|시부야|미나토|다이토|주오|지요다|스미다|고토)구$/.test(name) : townsIn(pref).includes(name.replace(/[시정촌]$/, "")));
/** 룰렛 칸: "JP-28/고베" */
export const spinOf = (l: Land) => [...l.towns].flatMap(([p, ns]) => ns.filter((n) => !n.endsWith("*")).map((n) => `${p}/${n}`));

/** 오사카부 → 오사카, 나가노현 → 나가노, 꽝남성 → 꽝남, 타이난시 → 타이난 (홋카이도는 그대로) */
export const shortPref = (n: string) => (n === "홋카이도" ? n : n.replace(/[현부도성시]$/, ""));
