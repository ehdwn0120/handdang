import type { Kind } from "../lib/cart";
import type { ReactNode, SVGProps } from "react";
import { shortPref } from "../geo/japan";
import { getRegion, guName, mapPath } from "../geo/regions";
import { back } from "../lib/router";

/** 냥이와 나비가 있는 앱 아이콘 */
export function Seal({ size = 40 }: { size?: number }) {
  return <img src="./art/icon.webp" width={size} height={size} alt="한땅한땅" style={{ borderRadius: size * 0.24 }} />;
}

/** 화면 맨 위 줄: 뒤로 · 제목 · 오른쪽 버튼 */
export function PageBar({ title, right }: { title?: ReactNode; right?: ReactNode }) {
  return (
    <div className="page-bar">
      <button className="icon-btn" onClick={back} aria-label="뒤로"><Back /></button>
      {typeof title === "string" ? <b>{title}</b> : title}
      {right ?? <span style={{ width: 44 }} />}
    </div>
  );
}

/** 고르는 단추의 지역 이름. 일본 현은 도시를 앞세움: 나고야 아이치 */
export function PlaceName({ code }: { code: string }) {
  const pref = code.startsWith("JP-") ? shortPref(getRegion(code)!.name) : "", name = guName(code);
  return <>{name}{pref && pref !== name && <small>{pref}</small>}</>;
}

/** up: 나라 이름이 바로 위 카드에 있을 때는 돌아가는 버튼만 */
export function Breadcrumb({ code, up, abroad, onGo }: { code: string | null; up: boolean; abroad: number; onGo: (c: string | null) => void }) {
  const path = code ? mapPath(code) : [];
  if (!code) return null; // 세계 첫 화면에선 안 보임 (들어가면 '세계'로 돌아가는 버튼이 됨)
  if (up) return <nav className="crumb crumb-up"><button onClick={() => onGo(null)}><Back size={16} />세계{code === "KR" && abroad > 0 && <b aria-label={`다녀온 나라 ${abroad}곳`}>{abroad}</b>}</button></nav>;
  return (
    <nav className="crumb" aria-label="현재 위치" ref={(n) => { if (n) n.scrollLeft = n.scrollWidth; }}>
      <button onClick={() => onGo(null)}>세계</button>
      {path.map((c, i) => (
        <span key={c}>
          <Chevron />
          <button onClick={() => onGo(c)} className={i === path.length - 1 ? "here" : ""}>
            {guName(c)}
          </button>
        </span>
      ))}
    </nav>
  );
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
export const Flag = (p: IP) => <I {...p}><path d="M5 21V4h14l-3.5 4.5L19 13H5" /></I>;
export const Clock = (p: IP) => <I {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></I>;
export const Gear = (p: IP) => <I {...p}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" /></I>;
export const X = (p: IP) => <I {...p}><path d="M18 6 6 18M6 6l12 12" /></I>;
export const Play = (p: IP) => <I {...p} fill="currentColor" stroke="none"><path d="M8 5.5v13l11-6.5-11-6.5Z" /></I>;
export const Question = (p: IP) => <I {...p}><path d="M8.2 8.6a3.9 3.9 0 0 1 7.6 1.2c0 2.6-3.8 3.2-3.8 5.7M12 19.2h.01" /></I>;
export const Search = (p: IP) => <I {...p}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></I>;
export const Calendar = (p: IP) => <I {...p}><rect x="4" y="5" width="16" height="16" rx="3" /><path d="M4 10h16M8 3v4M16 3v4" /></I>;
export const Pin = (p: IP) => <I {...p}><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z" /><circle cx="12" cy="9.5" r="2.5" /></I>;
const Cup = (p: IP) => <I {...p}><path d="M4 9h13v5a6 6 0 0 1-6 6h-1a6 6 0 0 1-6-6ZM17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 3v2.5M13 3v2.5" /></I>;
const Fork = (p: IP) => <I {...p}><path d="M7 3v18M4 3v4.5a3 3 0 0 0 6 0V3M17 21V3c-2.5 1-3.5 4-3.5 7.5V13H17" /></I>;
/** 사진이 없을 때 장소 종류를 알려 주는 그림 */
export const KindIcon = ({ kind, size }: { kind: Kind; size: number }) => kind === "food" ? <Fork size={size} /> : kind === "cafe" ? <Cup size={size} /> : <Pin size={size} />;
export const Paw = (p: IP) => <I {...p} fill="currentColor" stroke="none"><ellipse cx="5.4" cy="11" rx="2.1" ry="2.8" transform="rotate(-24 5.4 11)" /><ellipse cx="9.4" cy="6" rx="2.2" ry="3" transform="rotate(-8 9.4 6)" /><ellipse cx="14.6" cy="6" rx="2.2" ry="3" transform="rotate(8 14.6 6)" /><ellipse cx="18.6" cy="11" rx="2.1" ry="2.8" transform="rotate(24 18.6 11)" /><path d="M12 11.4c3 0 5.7 3.3 5.7 6 0 1.9-1.3 3-3 3-1.1 0-1.7-.5-2.7-.5s-1.6.5-2.7.5c-1.7 0-3-1.1-3-3 0-2.7 2.7-6 5.7-6Z" /></I>;
export const Check = (p: IP) => <I {...p}><path d="M20 6 9 17l-5-5" /></I>;
export const Camera = (p: IP) => <I {...p}><path d="M3 8a2 2 0 0 1 2-2h2l2-2.5h6L17 6h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" /><circle cx="12" cy="12.5" r="3.5" /></I>;
export const Person = (p: IP) => <I {...p}><circle cx="12" cy="8" r="4.5" /><path d="M3.5 21c1-5 4-7 8.5-7s7.5 2 8.5 7" /></I>;
export const Trash = (p: IP) => <I {...p}><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" /></I>;
export const Edit = (p: IP) => <I {...p}><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></I>;
export const Layers = (p: IP) => <I {...p}><path d="m12 2 10 5-10 5L2 7Z" /><path d="m2 17 10 5 10-5M2 12l10 5 10-5" /></I>;

