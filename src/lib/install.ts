// 홈 화면 설치 상태. beforeinstallprompt는 React보다 먼저 올 수 있어서 main.tsx에서 바로 잡아 둠
import { create } from "zustand";
import { isApp } from "./native";

type BIP = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

const ua = navigator.userAgent;
export const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const inApp = /KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line\//i.test(ua); // 앱 안 브라우저: 설치 불가
/** 안드로이드 웹(카톡, 삼성 인터넷, 크롬)에서만 '앱으로 열기'. 아이폰·컴퓨터·앱 안·홈 화면에 놓은 것에는 없음 */
export const canOpenApp = () => /Android/.test(ua) && !isStandalone() && localStorage.getItem(NO_APP) !== "1";
const NO_APP = "handdang-noapp";
/** 폰의 '지원되는 링크 열기'가 꺼져 있어도 열리는 주소. 앱이 없으면 같은 웹 화면으로 돌아옴(?noapp=1). 눌러서 갈 때만 됨 */
export function appLink(invite: string | null) {
  const at = `${location.host}${location.pathname}`, q = invite ? `invite=${invite}` : "";
  return `intent://${at}${q && `?${q}`}#Intent;scheme=https;package=com.handdang.app;S.browser_fallback_url=${encodeURIComponent(`${location.protocol}//${at}?${q && `${q}&`}noapp=1`)};end`;
}
/** 앱이 없어서 돌아왔으면 단추를 다시 안 보여 줌. 새 초대로 들어오면 그사이 깔았을 수 있으니 다시 보여 줌 */
export function backFromApp(): boolean {
  const u = new URL(location.href);
  if (!u.searchParams.has("noapp")) { if (u.searchParams.has("invite")) localStorage.removeItem(NO_APP); return false; }
  u.searchParams.delete("noapp");
  history.replaceState(history.state, "", u.pathname + u.search + u.hash);
  localStorage.setItem(NO_APP, "1");
  return true;
}
export const isStandalone = () => isApp ||
  matchMedia("(display-mode: standalone)").matches || (navigator as any).standalone === true;

type S = { evt: BIP | null; installed: boolean };
export const useInstall = create<S>(() => ({ evt: null, installed: isStandalone() }));

export function captureInstallEvents() {
  addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    useInstall.setState({ evt: e as BIP });
  });
  addEventListener("appinstalled", () => useInstall.setState({ evt: null, installed: true }));
}

/** 'android' = 설치 버튼, 'ios' = 공유 → 홈 화면에 추가 안내, 'inapp' = 다른 브라우저로 열기 안내 */
export function installMode(evt: BIP | null, installed: boolean): "android" | "ios" | "inapp" | null {
  if (installed) return null;
  if (inApp) return "inapp";
  if (evt) return "android";
  if (isIOS) return "ios";
  return null;
}

export async function promptInstall() {
  const evt = useInstall.getState().evt;
  if (!evt) return;
  await evt.prompt();
  const r = await evt.userChoice.catch(() => null);
  useInstall.setState({ evt: null, installed: r?.outcome === "accepted" });
}
