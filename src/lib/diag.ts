// 문의할 때 같이 보낼 정보: 앱 버전 · 폰 종류 · 최근 오류. 이 폰에만 저장하고, 사용자가 문의를 보낼 때만 나감
import { isStandalone } from "./install";
import { isApp } from "./native";
declare const __APP_VERSION__: string;
export const VERSION = __APP_VERSION__;
const KEY = "handdang-errors";
const EMAIL = import.meta.env.VITE_CONTACT_EMAIL as string | undefined;
export const KAKAO = import.meta.env.VITE_CONTACT_KAKAO as string | undefined;

/** 화면에 보여 줄 까닭. 우리가 쓴 우리말만 그대로 두고, 영어나 번호는 할 일로 바꿈 (원문은 noteError에 남음) */
export function why(e: unknown) {
  const m = (e as Error | undefined)?.message ?? String(e);
  if (/fetch|network|offline/i.test(m)) return "인터넷 연결을 확인하고 다시 해 주세요.";
  const t = m.replace(/^.*?(실패|서버|응답): /, "").replace(/^\d{3} /, "");
  if (/[가-힣]/.test(t)) return t;
  noteError("알림", e);
  return "지금은 안 돼요. 잠시 뒤에 다시 해 주세요.";
}

/** 오류를 최근 3개까지 기억. 이메일·초대 코드·주소 뒤의 서명은 가림 */
export function noteError(where: string, e: unknown) {
  const err = e as Error | undefined;
  const at = err?.stack?.split("\n").find((l) => /:\d+:\d+/.test(l))?.trim() ?? "";
  const line = `${new Date().toLocaleString("ko-KR")} [${where}] ${err?.message ?? String(e)} ${at}`
    .replace(/[^\s@]+@[^\s@]+/g, "(이메일)").replace(/[0-9a-f]{32}/g, "(코드)").replace(/\?[^\s:]*/g, "").slice(0, 300);
  try {
    const old: string[] = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    if (old[0]?.split("] ")[1] === line.split("] ")[1]) return; // 같은 오류가 이어지면 한 번만
    localStorage.setItem(KEY, JSON.stringify([line, ...old].slice(0, 3)));
  } catch { /* 저장 공간이 없으면 넘어감 */ }
}

export function captureErrors() {
  window.addEventListener("error", (e) => noteError("화면", e.error ?? e.message));
  window.addEventListener("unhandledrejection", (e) => noteError("작업", e.reason));
}

export function diagText() {
  let errs: string[] = [];
  try { errs = JSON.parse(localStorage.getItem(KEY) ?? "[]"); } catch { /* 깨진 값은 무시 */ }
  const app = isApp ? "스토어 앱" : isStandalone() ? "설치한 앱" : "브라우저";
  return `앱 버전: ${VERSION}\n폰: ${navigator.userAgent}\n여는 방법: ${app} · ${innerWidth}×${innerHeight}\n최근 오류:\n${errs.join("\n") || "없음"}`;
}

export const hasDesk = !!(EMAIL || KAKAO); // 고객센터 주소가 있는지
/** about: 신고할 글 정보. 없으면 그냥 문의 */
export const mailHref = (about?: string) => EMAIL
  ? `mailto:${EMAIL}?subject=${encodeURIComponent(about ? "한땅한땅 신고" : "한땅한땅 문의")}&body=${encodeURIComponent(about ? `어떤 점이 문제인지 적어 주세요.\n\n\n----- 신고한 글 -----\n${about}` : `어떤 점이 이상했는지 적어 주세요.\n\n\n----- 아래는 문제를 찾는 데 쓰는 정보예요 -----\n${diagText()}`)}`
  : null;
