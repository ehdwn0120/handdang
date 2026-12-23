import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { back } from "../lib/router";
import { Chevron, X } from "./bits";

/** 아래에서 올라오는 창. 폰의 뒤로가기로 닫힘 */
export function Pane({ title, label = title, className = "set-pane", onClose = back, children }: { title?: string; label?: string; className?: string; onClose?: () => void; children: ReactNode }) {
  return createPortal(
    <div className="gate-back team-back" onClick={onClose}>
      <div className={`gate-sheet card ${className}`} role="dialog" aria-label={label} onClick={(e) => e.stopPropagation()}>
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
