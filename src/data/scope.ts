// 이 화면이 보고 있는 팀. 앱을 여는 순간 정해지고, 팀을 바꾸면 앱을 새로 엶 → 두 팀 기록이 섞일 틈이 없음.
//  · 이 폰에서 처음 쓴 팀(BASE)은 예전부터 쓰던 저장함 "handdang", 다른 팀은 "handdang-팀ID"
export const BASE = "handdang-family", NOW = "handdang-now";
const link = new URL(location.href), uuid = /^[0-9a-f-]{36}$/;
/** 알림을 눌러 들어온 기록 (?team=팀&open=기록, 기록이 없으면 팀만). 내가 들어간 팀일 때만 그 팀으로 엶 */
export const wanted = ((team, trip) => {
  if (!team) return null;
  link.searchParams.delete("team"); link.searchParams.delete("open");
  history.replaceState(history.state, "", link.pathname + link.search + link.hash);
  if (!uuid.test(team) || (trip && !uuid.test(trip)) || !(localStorage.getItem("handdang-teams") ?? localStorage.getItem(BASE) ?? "").includes(team)) return null;
  localStorage.setItem(NOW, team);
  return trip;
})(link.searchParams.get("team"), link.searchParams.get("open"));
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
