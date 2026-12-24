// 새 버전이 올라오면 알아서 바꿈. 앱을 다시 볼 때마다 확인하고, 하던 일을 끊지 않을 때만 새로 고침
import { currentRoute } from "./router";
import { useCart } from "./cart";
import { useDraft } from "./store";

/** 새로 고쳐도 잃을 게 없는 화면인지: 쓰던 기록·담아 둔 곳·입력 칸·사진 고르기가 없을 때 */
function idle() {
  const r = currentRoute();
  return !useDraft.getState().draft && !useCart.getState().picks.length && !r.edit && !r.trip && !r.rec && !r.pop && !document.querySelector("input, textarea, .dlg, .tut, .toast");
}

export function keepFresh() {
  const sw = navigator.serviceWorker;
  if (!sw) return;
  let fresh = false, touched = false;
  let had = !!sw.controller; // 처음 설치할 때는 새로 고칠 필요 없음
  const apply = () => { if (fresh && idle()) { fresh = false; location.reload(); } };
  window.addEventListener("pointerdown", () => { touched = true; }, { once: true, capture: true });
  sw.addEventListener("controllerchange", () => {
    if (!had) { had = true; return; }
    fresh = true;
    if (!touched || document.hidden) apply(); // 막 열어서 아직 안 만졌거나 안 보고 있으면 바로
  });
  window.addEventListener("hashchange", () => setTimeout(apply, 600)); // 쓰는 중에 받았으면 다음 화면으로 넘어갈 때 (새 화면의 창·알림이 뜬 뒤에 확인)
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return apply(); // 다른 앱으로 간 사이에
    touched = false;
    void sw.getRegistration().then((r) => r?.update()).catch(() => {}); // 인터넷이 없으면 다음에
  });
}
