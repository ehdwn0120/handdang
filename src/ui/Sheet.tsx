import { useEffect, useRef, useState, type ReactNode } from "react";
import "./sheet.css";

export type Snap = "peek" | "half" | "full";
const RATIO: Record<Snap, number> = { peek: 0.36, half: 0.6, full: 0.92 };

type Props = {
  label: string;
  snap: Snap;
  onSnap: (s: Snap) => void;
  onClose: () => void;
  onHeight?: (px: number) => void;
  header: ReactNode;
  children: ReactNode;
  bottomOffset?: number; // 탭바 높이
};

/** 아래에서 올라오는 시트: 손잡이를 끌어 3단 스냅, 아래로 쓸어 닫기 */
export default function Sheet({ label, snap, onSnap, onClose, onHeight, header, children, bottomOffset = 0 }: Props) {
  const [vh, setVh] = useState(() => window.innerHeight);
  const [drag, setDrag] = useState<number | null>(null);
  const start = useRef<{ y: number; h: number; t: number } | null>(null);

  useEffect(() => {
    const r = () => setVh(window.innerHeight);
    window.addEventListener("resize", r);
    return () => window.removeEventListener("resize", r);
  }, []);

  const avail = vh - bottomOffset;
  const target = Math.round(avail * RATIO[snap]);
  const height = drag ?? target;

  useEffect(() => { onHeight?.(target + bottomOffset); }, [target, bottomOffset, onHeight]);

  const down = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    start.current = { y: e.clientY, h: height, t: performance.now() };
  };
  const move = (e: React.PointerEvent) => {
    if (!start.current) return;
    setDrag(Math.max(60, Math.min(avail * 0.95, start.current.h - (e.clientY - start.current.y))));
  };
  const up = (e: React.PointerEvent) => {
    if (!start.current) return;
    const dy = e.clientY - start.current.y;
    const v = dy / Math.max(1, performance.now() - start.current.t); // px/ms, +는 아래로
    const h = start.current.h - dy;
    start.current = null;
    setDrag(null);
    if (Math.abs(dy) < 6) { // 탭 → 다음 단계
      onSnap(snap === "peek" ? "half" : snap === "half" ? "full" : "half");
      return;
    }
    if (dy > 32 && snap === "peek") return onClose(); // 가장 낮은 단계에서는 조금만 내려도 위 지역으로
    if (v > 0.8) return onSnap(snap === "full" ? "half" : "peek");
    if (v < -0.8) return onSnap(snap === "peek" ? "half" : "full");
    const best = (Object.keys(RATIO) as Snap[]).reduce((a, b) =>
      Math.abs(avail * RATIO[b] - h) < Math.abs(avail * RATIO[a] - h) ? b : a,
    );
    if (h < avail * RATIO.peek * 0.6) onClose();
    else onSnap(best);
  };

  return (
    <section
      className={`sheet${drag !== null ? " dragging" : ""}`}
      style={{ height, bottom: bottomOffset }}
      role="dialog"
      aria-modal="false"
      aria-label={label}
    >
      <div className="sheet-grab" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <div className="sheet-handle" aria-hidden />
        {header}
      </div>
      <div className="sheet-body">{children}</div>
    </section>
  );
}
