// 해시 라우터: #/r/KR-11590?trip=ID&edit=new&tab=timeline
// 시트 열기는 history에 쌓여서 휴대폰 뒤로가기로 하나씩 닫히고, 지도의 지역은 눌렀던 순서와 상관없이 한 단계 위로 감.
import { useSyncExternalStore } from "react";
import { mapPath } from "../geo/regions";

export type Route = {
  region: string | null;
  trip: string | null;
  edit: string | null; // 'new' | tripId
  tab: "map" | "land" | "timeline" | "settings"; // land = 우리 땅 (주소는 예전 그대로 conq=1)
  pick: boolean; // 지도에서 여러 곳 선택 모드
  rec: boolean; // 이 지역 추천 화면
  recap: string | null; // 연말 결산 (연도), 여권은 "pass"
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
// 지도에서는 몇 단계째인지(d)와 이 지도를 연 단계(b)도: 뒤로 가면 그 단계의 위 지역으로 바꿔 보여 줌
type Mark = { i?: number; from?: string; d?: number; b?: number };
const mark = () => (history.state ?? {}) as Mark;
const here = () => location.hash || "#/";
const changed = () => window.dispatchEvent(new HashChangeEvent("hashchange"));
let pickFrom: number | null = null;

const onMap = (r: Route) => r.tab === "map" && !(r.trip || r.rec || r.recap || r.home || r.pop) && (r.pick || !r.edit);
const chain = (code: string | null) => (code ? mapPath(code) : []); // 세계는 빈 경로라 -1단계
const depth = (r: Route): Mark => (onMap(r) ? { d: chain(r.region).length - 1, b: chain(r.region).length - 1 } : {});
let at: { route: Route; m: Mark } | null = null; // 지금 화면. 뒤로 간 뒤에 어디서 왔는지 알려고
let landing: { next: string; m: Mark } | null = null; // 여러 단계 위로 갈 때 내려설 곳
const remember = () => { at = { route: currentRoute(), m: mark() }; };
remember();

window.addEventListener("popstate", () => {
  const s = mark(), was = at;
  if (landing) history.replaceState({ ...s, ...landing.m }, "", landing.next);
  else if (was && s.d != null && was.m.d != null && s.d < was.m.d && s.d >= was.m.b!) {
    const up = s.d < 0 ? null : chain(was.route.region)[s.d];
    if (up !== undefined) history.replaceState(s, "", format({ ...currentRoute(), region: up }));
  }
  landing = null;
  remember();
});

/** 지도에서 다른 지역으로. 쌓인 칸 수를 늘 그 지역의 단계에 맞춤 */
function move(next: string, region: string | null) {
  const path = chain(region), t = path.length - 1, now = currentRoute(), m = { ...depth(now), ...mark() }, d = m.d!, b = m.b!;
  if (t < d && d > b) { // 위로
    if (leaving) return;
    const to = Math.max(t, b);
    landing = { next, m: { d: t, b: Math.min(b, t) } };
    return step(to - d);
  }
  if (t <= d) history.replaceState({ ...m, d: t, b: Math.min(b, t) }, "", next);
  else {
    if (mark().d == null) history.replaceState(m, "");
    for (let k = d + 1; k <= t; k++) history.pushState({ i: (mark().i ?? 0) + 1, from: here(), d: k, b }, "", format({ ...now, region: path[k] }));
  }
  remember();
  changed();
}

/** 현재 경로를 바탕으로 일부만 바꿔 이동. 위에 뜬 창(pop)은 따로 말하지 않으면 닫힘
 *  방금 있던 화면으로 가는 거면 새로 쌓지 않고 뒤로 감 (뒤로 가기가 같은 자리를 맴돌지 않게) */
export function go(patch: Partial<Route>, opts: { replace?: boolean } = {}) {
  const now = currentRoute(), to = { ...now, pop: null, ...patch }, next = format(to);
  if (next === here()) return;
  if (!opts.replace && now.region !== to.region && onMap(now) && next === format({ ...now, region: to.region })) return move(next, to.region);
  const m = mark();
  if (next === m.from) return back();
  if (patch.pick) pickFrom = m.i ?? 0;
  if (opts.replace) history.replaceState({ i: m.i, from: m.from, ...depth(to) }, "", next);
  else history.pushState({ i: (m.i ?? 0) + 1, from: here(), ...depth(to) }, "", next);
  remember();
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
