import { useEffect, useRef } from "react";
import { create } from "zustand";

// 앱 디자인에 맞춘 확인 창(아래에서 올라오는 시트)과 잠깐 뜨는 알림. 브라우저 기본 confirm/alert 대신 씀.
type Ask = { title: string; message?: string; ok: string; no?: string; danger?: boolean };
const useDlg = create<{ ask: Ask | null; toast: string | null }>(() => ({ ask: null, toast: null }));

/** 확인 시트. 폰의 뒤로가기는 화면을 옮기지 않고 시트만 닫음(= 취소) */
export function ask(o: Ask): Promise<boolean> {
  if (useDlg.getState().ask) return open; // 이미 떠 있으면 그 답을 같이 기다림
  return open = new Promise((done) => {
    history.pushState({ ...history.state, i: (history.state?.i ?? 0) + 1, dlg: 1 }, "");
    window.addEventListener("popstate", () => { useDlg.setState({ ask: null }); done(answer); }, { once: true });
    answer = false;
    useDlg.setState({ ask: o });
  });
}
let open: Promise<boolean> = Promise.resolve(false);
let answer = false;
let closing = false;
const close = (v: boolean) => {
  if (closing) return; // 두 번 눌러도 한 번만 뒤로
  closing = true; answer = v;
  window.addEventListener("popstate", () => { closing = false; }, { once: true });
  history.back();
};

// 닫힌 확인 창 자리로 '앞으로' 가면 보여 줄 것이 없으니 바로 되돌림
window.addEventListener("popstate", (e) => { if (e.state?.dlg && !useDlg.getState().ask) history.back(); });

let timer: ReturnType<typeof setTimeout> | undefined;
export function toast(msg: string) {
  clearTimeout(timer);
  useDlg.setState({ toast: msg });
  timer = setTimeout(() => useDlg.setState({ toast: null }), Math.max(2200, msg.length * 110)) /* 긴 말은 읽을 만큼 더 */;
}

export function DialogRoot() {
  const { ask: a, toast: t } = useDlg();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!a) return;
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    return () => before?.focus?.();
  }, [a]);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") close(false);
    if (e.key !== "Tab") return; // 시트 안에서만 이동
    const b = [...box.current!.querySelectorAll("button")];
    const i = b.indexOf(document.activeElement as HTMLButtonElement);
    e.preventDefault();
    b[(i + (e.shiftKey ? b.length - 1 : 1)) % b.length]?.focus();
  };
  return (
    <>
      {a && (
        <div className="dlg-dim" onClick={() => close(false)}>
          <div ref={box} tabIndex={-1} onKeyDown={onKey} className="dlg" role="alertdialog" aria-modal="true" aria-labelledby="dlg-t" onClick={(e) => e.stopPropagation()}>
            <h3 id="dlg-t">{a.title}</h3>
            {a.message && <p>{a.message}</p>}
            <div className="dlg-btns">
              <button className="btn" onClick={() => close(false)}>{a.no ?? "취소"}</button>
              <button className={`btn ${a.danger ? "btn-danger" : "btn-primary"}`} onClick={() => close(true)}>{a.ok}</button>
            </div>
          </div>
        </div>
      )}
      {t && <div className="toast" role="status">{t}</div>}
    </>
  );
}
