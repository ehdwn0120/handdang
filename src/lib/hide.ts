// 이 사람 글 숨기기: 이 폰에서만 기록과 댓글을 안 보여 줌. 지도 색과 정복 수는 그대로
import { useMemo } from "react";
import type { TripFull } from "../data/repo";
import { famNow } from "../data/scope";
import { ask, toast } from "./Dialog";
import { usePrefs } from "./store";

// shortcut: 기록에는 쓴 사람이 이름으로만 남아서 이름으로 가림. 그 사람이 이름을 바꾸면 다시 숨겨야 함
const key = (name: string) => `${famNow() ?? ""}|${name}`;
/** 이 팀에서 숨긴 이름들 */
export const useHidden = () => { const all = usePrefs((s) => s.hidden), head = key(""); return useMemo(() => all.filter((k) => k.startsWith(head)).map((k) => k.slice(head.length)), [all, head]); };
export const unhide = (name: string) => usePrefs.setState((s) => ({ hidden: s.hidden.filter((k) => k !== key(name)) }));
export async function hide(name: string) {
  if (!(await ask({ title: `'${name}' 님 글을 숨길까요?`, message: "이 폰에서만 기록과 댓글이 안 보여요. 상대방은 몰라요. 설정의 팀 관리에서 다시 볼 수 있어요.", ok: "숨기기" }))) return;
  usePrefs.setState((s) => ({ hidden: [...new Set([...s.hidden, key(name)])] }));
  toast(`'${name}' 님 글을 숨겼어요`);
}
/** 숨긴 사람의 기록과 댓글을 뺀 목록 */
export function useSeen(trips: TripFull[]) {
  const hidden = useHidden();
  return useMemo(() => !hidden.length ? trips : trips.filter((t) => !hidden.includes(t.author)).map((t) => ({ ...t, marks: t.marks.filter((m) => !hidden.includes(m.author)) })), [trips, hidden]);
}
