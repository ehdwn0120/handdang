import { useEffect, useRef, useState, type SVGProps } from "react";
import { getRegion, pathOf } from "../geo/regions";

/** 낙관 로고 "김가네圖" */
export function Seal({ size = 40, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={className} role="img" aria-label="김가네 대동여지도">
      <g transform="rotate(-4 50 50)" fill="none" stroke="var(--seal)">
        <rect x="6" y="6" width="88" height="88" rx="7" strokeWidth="6" />
        <rect x="14" y="14" width="72" height="72" rx="3" strokeWidth="1.5" opacity=".6" />
      </g>
      <g transform="rotate(-4 50 50)" fill="var(--seal)" fontFamily="Gowun Batang, serif" fontWeight="700" fontSize="31" textAnchor="middle">
        <text x="33" y="46">김</text>
        <text x="67" y="46">가</text>
        <text x="33" y="80">네</text>
        <text x="67" y="80">圖</text>
      </g>
    </svg>
  );
}

export function Breadcrumb({ code, onGo }: { code: string | null; onGo: (c: string | null) => void }) {
  const path = code ? pathOf(code) : [];
  if (!code) return null; // 세계 첫 화면에선 안 보임 (들어가면 '세계'로 돌아가는 버튼이 됨)
  return (
    <nav className="crumb" aria-label="현재 위치">
      <button onClick={() => onGo(null)}>세계</button>
      {path.map((c, i) => (
        <span key={c}>
          <Chevron />
          <button onClick={() => onGo(c)} className={i === path.length - 1 ? "here" : ""}>
            {getRegion(c)?.name ?? c}
          </button>
        </span>
      ))}
    </nav>
  );
}

export function CountUp({ value, duration = 900 }: { value: number; duration?: number }) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const a = from.current;
    if (reduce || a === value) { setShown(value); from.current = value; return; }
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / duration);
      const e = 1 - Math.pow(1 - k, 3);
      setShown(Math.round(a + (value - a) * e));
      if (k < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return <>{shown}</>;
}

// ---- 아이콘 (Lucide 계열 선 아이콘) ----
type IP = SVGProps<SVGSVGElement> & { size?: number };
const I = ({ size = 22, children, ...p }: IP) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden {...p}>
    {children}
  </svg>
);
export const Chevron = (p: IP) => <I size={14} {...p}><path d="m9 18 6-6-6-6" /></I>;
export const Back = (p: IP) => <I {...p}><path d="m15 18-6-6 6-6" /></I>;
export const Plus = (p: IP) => <I {...p}><path d="M12 5v14M5 12h14" /></I>;
export const MapIcon = (p: IP) => <I {...p}><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Z" /><path d="M9 4v14M15 6v14" /></I>;
export const Clock = (p: IP) => <I {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></I>;
export const Gear = (p: IP) => <I {...p}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" /></I>;
export const X = (p: IP) => <I {...p}><path d="M18 6 6 18M6 6l12 12" /></I>;
export const Play = (p: IP) => <I {...p} fill="currentColor" stroke="none"><path d="M8 5.5v13l11-6.5-11-6.5Z" /></I>;
export const Question = (p: IP) => <I {...p}><path d="M8.2 8.6a3.9 3.9 0 0 1 7.6 1.2c0 2.6-3.8 3.2-3.8 5.7M12 19.2h.01" /></I>;
export const Search = (p: IP) => <I {...p}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></I>;
export const Pin = (p: IP) => <I {...p}><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z" /><circle cx="12" cy="9.5" r="2.5" /></I>;
export const Check = (p: IP) => <I {...p}><path d="M20 6 9 17l-5-5" /></I>;
export const Trash = (p: IP) => <I {...p}><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" /></I>;
export const Edit = (p: IP) => <I {...p}><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></I>;
export const Layers = (p: IP) => <I {...p}><path d="m12 2 10 5-10 5L2 7Z" /><path d="m2 17 10 5 10-5M2 12l10 5 10-5" /></I>;
