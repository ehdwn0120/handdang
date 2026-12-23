// 해시 라우터: #/r/KR-11590?trip=ID&edit=new&tab=timeline
// 지역 이동·시트 열기가 모두 history에 쌓여서 휴대폰 뒤로가기로 한 단계씩 돌아감.
import { useSyncExternalStore } from "react";

export type Route = {
  region: string | null;
  trip: string | null;
  edit: string | null; // 'new' | tripId
  tab: "map" | "land" | "timeline" | "settings"; // land = 우리 땅 (주소는 예전 그대로 conq=1)
  pick: boolean; // 지도에서 여러 곳 선택 모드
  rec: boolean; // 이 지역 추천 화면
  recap: string | null; // 연말 결산 (연도)
  home: boolean; // 집 주소 찾기
  pop: string | null; // 화면 위에 뜬 창 (날짜 고르기, 가게 정보, 사진 크게 보기 …)
};

function parse(hash: string): Route {
  const h = hash.replace(/^#/, "") || "/";
  const [path, qs = ""] = h.split("?");
  const q = new URLSearchParams(qs);
  const m = path.match(/^\/r\/([^/]+)/);
  const tab = q.get("tab");
  return {
    region: m ? decodeURIComponent(m[1]) : null,
    trip: q.get("trip"),
    edit: q.get("edit"),
    tab: q.get("conq") === "1" ? "land" : tab === "timeline" || tab === "settings" ? tab : "map",
    pick: q.get("pick") === "1",
    rec: q.get("rec") === "1",
    recap: q.get("recap"),
    home: q.get("home") === "1",
    pop: q.get("pop"),
  };
}

export function format(r: Partial<Route>): string {
  const q = new URLSearchParams();
  if (r.tab === "land") q.set("conq", "1");
  else if (r.tab && r.tab !== "map") q.set("tab", r.tab);
  if (r.trip) q.set("trip", r.trip);
  if (r.edit) q.set("edit", r.edit);
  if (r.pick) q.set("pick", "1");
  if (r.rec) q.set("rec", "1");
  if (r.recap) q.set("recap", r.recap);
  if (r.home) q.set("home", "1");
  if (r.pop) q.set("pop", r.pop);
  const s = q.toString();
  return `#${r.region ? `/r/${encodeURIComponent(r.region)}` : "/"}${s ? `?${s}` : ""}`;
}

const subscribe = (cb: () => void) => {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
};
const snapshot = () => location.hash;

export function useRoute(): Route {
  const h = useSyncExternalStore(subscribe, snapshot);
  return parse(h);
}

export function currentRoute(): Route {
  return parse(location.hash);
}

// 기록 한 칸마다 몇 번째인지(i)와 어디서 왔는지(from)를 적어 둠
type Mark = { i?: number; from?: string };
const mark = () => (history.state ?? {}) as Mark;
const here = () => location.hash || "#/";
const changed = () => window.dispatchEvent(new HashChangeEvent("hashchange"));
let pickFrom: number | null = null;

/** 현재 경로를 바탕으로 일부만 바꿔 이동. 위에 뜬 창(pop)은 따로 말하지 않으면 닫힘
 *  방금 있던 화면으로 가는 거면 새로 쌓지 않고 뒤로 감 (뒤로 가기가 같은 자리를 맴돌지 않게) */
export function go(patch: Partial<Route>, opts: { replace?: boolean } = {}) {
  const next = format({ ...currentRoute(), pop: null, ...patch });
  if (next === here()) return;
  const m = mark();
  if (next === m.from) return back();
  if (patch.pick) pickFrom = m.i ?? 0;
  if (opts.replace) history.replaceState(m, "", next);
  else history.pushState({ i: (m.i ?? 0) + 1, from: here() }, "", next);
  changed();
}

let leaving = false;
function step(n: number) {
  if (leaving) return; // 두 번 눌러도 한 번만
  leaving = true;
  const end = () => { leaving = false; clearTimeout(t); window.removeEventListener("popstate", end); };
  const t = setTimeout(end, 600);
  window.addEventListener("popstate", end);
  history.go(n);
}

/** 앱 안의 뒤로·닫기 버튼은 모두 이것: 휴대폰 뒤로 가기와 똑같이 한 단계 */
export function back() {
  if (mark().i) return step(-1);
  // 앱 안에서 온 기록이 없으면 앱 밖으로 나가지 않게 바탕 화면으로
  history.replaceState(mark(), "", format({ region: currentRoute().region, tab: currentRoute().tab }));
  changed();
}

/** 지도에서 여러 곳 고르기를 끝내고, 시작했던 기록 화면으로 한 번에 */
export function leavePick() {
  const i = mark().i ?? 0;
  if (pickFrom != null && i > pickFrom) step(pickFrom - i);
  else go({ pick: false });
}

/** 화면 위에 뜨는 창 하나. 열면 뒤로 가기 한 단계가 생기고, 뒤로 가면 창만 닫힘 */
export function usePop(name: string) {
  return { on: useRoute().pop === name, open: () => go({ pop: name }) };
}
