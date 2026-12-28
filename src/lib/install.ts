// 홈 화면 설치 상태. beforeinstallprompt는 React보다 먼저 올 수 있어서 main.tsx에서 바로 잡아 둠
import { create } from "zustand";
import { isApp } from "./native";

type BIP = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

const ua = navigator.userAgent;
export const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const inApp = /KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line\//i.test(ua); // 앱 안 브라우저: 설치 불가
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
