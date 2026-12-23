// 이 화면이 보고 있는 팀. 앱을 여는 순간 정해지고, 팀을 바꾸면 앱을 새로 엶 → 두 팀 기록이 섞일 틈이 없음.
//  · 이 폰에서 처음 쓴 팀(BASE)은 예전부터 쓰던 저장함 "handdang", 다른 팀은 "handdang-팀ID"
export const BASE = "handdang-family", NOW = "handdang-now";
const base = localStorage.getItem(BASE), now = localStorage.getItem(NOW);
/** 처음 쓴 팀이면 "", 다른 팀이면 팀ID */
export const SCOPE = now && now !== base ? now : "";
let fam: string | null = SCOPE || base;
export const famNow = () => fam;
export const setFam = (f: string | null) => { fam = f; };

const isBase = (id: string) => (id === fam ? !SCOPE : id === localStorage.getItem(BASE));
export const dbName = (id: string) => (isBase(id) ? "handdang" : `handdang-${id}`);
/** 팀마다 따로 적어 둘 값의 이름 */
export const scoped = (key: string, id: string | null = fam) => (!id || isBase(id) ? key : `${key}:${id}`);
