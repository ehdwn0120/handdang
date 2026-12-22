// 해시 라우터: #/r/KR-11590?trip=ID&edit=new&tab=timeline
// 지역 이동·시트 열기가 모두 history에 쌓여서 휴대폰 뒤로가기로 한 단계씩 돌아감.
import { useSyncExternalStore } from "react";

export type Route = {
  region: string | null;
  trip: string | null;
  edit: string | null; // 'new' | tripId
  tab: "map" | "timeline" | "settings";
  pick: boolean; // 지도에서 여러 곳 선택 모드
  rec: boolean; // 이 지역 추천 화면
  recap: string | null; // 연말 결산 (연도)
  conq: boolean; // 정복 현황
  home: boolean; // 집 주소 찾기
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
    tab: tab === "timeline" || tab === "settings" ? tab : "map",
    pick: q.get("pick") === "1",
    rec: q.get("rec") === "1",
    recap: q.get("recap"),
    conq: q.get("conq") === "1",
    home: q.get("home") === "1",
  };
}

export function format(r: Partial<Route>): string {
  const q = new URLSearchParams();
  if (r.tab && r.tab !== "map") q.set("tab", r.tab);
  if (r.trip) q.set("trip", r.trip);
  if (r.edit) q.set("edit", r.edit);
  if (r.pick) q.set("pick", "1");
  if (r.rec) q.set("rec", "1");
  if (r.recap) q.set("recap", r.recap);
  if (r.conq) q.set("conq", "1");
  if (r.home) q.set("home", "1");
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

/** 현재 경로를 바탕으로 일부만 바꿔 이동 */
export function go(patch: Partial<Route>, opts: { replace?: boolean } = {}) {
  const next = format({ ...currentRoute(), ...patch });
  if (next === (location.hash || "#/")) return;
  if (opts.replace) history.replaceState(null, "", next), window.dispatchEvent(new HashChangeEvent("hashchange"));
  else location.hash = next;
}
