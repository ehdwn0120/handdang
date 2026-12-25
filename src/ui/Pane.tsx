import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { back } from "../lib/router";
import { Chevron, X } from "./bits";

/** 창이 열려 있는 동안 초점을 창 안에 둠. Esc로 닫고, 닫히면 누르던 곳으로 돌아감 */
export function useModal<T extends HTMLElement>(onClose: () => void) {
  const box = useRef<T>(null), close = useRef(onClose), was = useRef(document.activeElement as HTMLElement | null); // 창 안 칸이 초점을 가져가기 전에 기억
  close.current = onClose;
  useEffect(() => {
    const el = box.current!, before = was.current;
    el.tabIndex = -1;
    if (!el.contains(document.activeElement)) el.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.repeat) { e.stopPropagation(); close.current(); }
      if (e.key !== "Tab") return;
      const all = [...el.querySelectorAll<HTMLElement>("button:enabled, a[href], input:enabled, summary")].filter((x) => x.offsetParent);
      const edge = e.shiftKey ? all[0] : all.at(-1);
      if (document.activeElement !== edge && !(e.shiftKey && document.activeElement === el)) return;
      e.preventDefault();
      (e.shiftKey ? all.at(-1) : all[0])?.focus();
    };
    el.addEventListener("keydown", key);
    // 글 쓰는 칸으로 되돌리면 폰 자판이 다시 올라와서 뺌
    return () => { el.removeEventListener("keydown", key); if (before && !/INPUT|TEXTAREA/.test(before.tagName)) before.focus({ preventScroll: true }); };
  }, []);
  return box;
}

/** 아래에서 올라오는 창. 폰의 뒤로가기로 닫힘 */
export function Pane({ title, label = title, className = "set-pane", onClose = back, children }: { title?: string; label?: string; className?: string; onClose?: () => void; children: ReactNode }) {
  const box = useModal<HTMLDivElement>(onClose);
  return createPortal(
    <div className="gate-back team-back" onClick={onClose}>
      <div ref={box} className={`gate-sheet card ${className}`} role="dialog" aria-modal="true" aria-label={label} onClick={(e) => e.stopPropagation()}>
        <button className="icon-btn team-x" onClick={onClose} aria-label="닫기"><X /></button>
        {title && <h2>{title}</h2>}
        {children}
      </div>
    </div>, document.body);
}

/** 누르는 한 줄: 왼쪽 이름(설명), 오른쪽 값과 화살표 */
export function Row({ label, sub, value, onClick, danger, disabled, open }: { label: string; sub?: ReactNode; value?: ReactNode; onClick?: () => void; danger?: boolean; disabled?: boolean; open?: boolean }) {
  if (!onClick) return <div className="set-row"><span className="set-l">{label}{sub && <small>{sub}</small>}</span><span className="set-v">{value}</span></div>;
  return (
    <button className={`set-row${danger ? " danger" : ""}`} onClick={onClick} disabled={disabled} aria-expanded={open}>
      <span className="set-l">{label}{sub && <small>{sub}</small>}</span>
      {value != null && <span className="set-v">{value}</span>}
      <Chevron />
    </button>
  );
}

/** 몇 가지 중 하나 고르기 */
export function Seg<T extends string>({ value, onPick, items }: { value: T | null; onPick: (v: T) => void; items: [T, string][] }) {
  return <div className="set-pick">{items.map(([v, l]) => <button key={v} aria-pressed={value === v} onClick={() => onPick(v)}>{l}</button>)}</div>;
}
