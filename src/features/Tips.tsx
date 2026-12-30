// 처음 쓰는 사람에게 한 번씩 뜨는 안내: 그림 하나, 두 줄, 단추 하나 (사진 넣기 · 가고 싶은 곳 담기).
// 그림은 무채색. 색은 저절로 붙는 이름표와 '담음'에만 써서 눈이 그리로 가게
import type { ReactNode } from "react";
import { back } from "../lib/router";
import { Calendar, Check, Pin } from "../ui/bits";
import { Pane } from "../ui/Pane";
import "./tips.css";

function Tip({ label, alt, pic, title, button, onGo }: { label: string; alt: string; pic: ReactNode; title: ReactNode; button: string; onGo?: () => void }) {
  return (
    <Pane label={label} className="tip">
      <div className="tip-pic" role="img" aria-label={alt}>{pic}</div>
      <h2>{title}</h2>
      <button className="btn btn-primary" onClick={() => { onGo?.(); back(); }}>{button}</button>
    </Pane>
  );
}

/** 사진만 넣으면 어디·언제가 저절로 적힘 */
export const PhotoTip = ({ onPick }: { onPick: () => void }) => (
  <Tip label="사진으로 기록하기" alt="사진에 전주시 풍남동, 11월 14일이 저절로 붙은 모습" title={<>사진만 넣어 보세요<br />어디, 언제는 알아서 적어요</>} button="사진 고르기" onGo={onPick} pic={<>
    <svg viewBox="0 0 300 180" preserveAspectRatio="xMidYMid slice">
      <path fill="#e4e7eb" d="M0 0h300v180H0z" /><circle cx="246" cy="46" r="20" fill="#f7f8fa" />
      <path fill="#cdd2d8" d="m0 122 74-68 62 52 48-36 116 66v44H0z" /><path fill="#aeb5be" d="M0 142q75-26 150-8t150-4v50H0z" />
      <path fill="#6b7480" d="M84 92h84l16 18H68z" /><path fill="#f7f8fa" d="M84 110h84v34H84z" /><path fill="#6b7480" d="M116 118h20v26h-20z" />
    </svg>
    <span className="tip-tag tip-top"><Pin size={18} />전주시 풍남동</span>
    <span className="tip-tag"><Calendar size={18} />11.14 (토)</span>
  </>} />
);

const CARDS = [
  <><path fill="#e4e7eb" d="M0 0h88v62H0z" /><path fill="#cdd2d8" d="m0 44 26-24 20 18 14-10 28 20v14H0z" /><path fill="#aeb5be" d="M0 52q44-10 88 0v10H0z" /></>,
  <><path fill="#e4e7eb" d="M0 0h88v62H0z" /><path fill="#6b7480" d="M20 32h48a24 20 0 0 1-48 0z" /><path fill="none" stroke="#aeb5be" strokeWidth="3" strokeLinecap="round" d="M34 24q-4-5 0-10M46 24q-4-5 0-10M58 24q-4-5 0-10" /></>,
  <><path fill="#e4e7eb" d="M0 0h88v62H0z" /><path fill="#fff" d="M28 20h28v18a10 10 0 0 1-10 10h-8a10 10 0 0 1-10-10z" /><path fill="none" stroke="#fff" strokeWidth="4" d="M56 25h4a6 6 0 0 1 0 12h-4" /><path fill="#6b7480" d="M28 20h28v5H28z" /></>,
];
/** 추천에서 담은 곳이 계획이 됨 */
export const PickTip = () => (
  <Tip label="가고 싶은 곳 추가" alt="명소, 식당, 카페를 추가하니 여행 계획이 된 모습" title={<>가고 싶은 곳을 추가해 보세요<br />한 번에 계획이 돼요</>} button="추가하러 가기" pic={<>
    <div className="tip-cards">{CARDS.map((c, i) => <div key={i}><svg viewBox="0 0 88 62" preserveAspectRatio="xMidYMid slice">{c}</svg><span><Check size={14} />추가함</span></div>)}</div>
    <span className="tip-tag"><Calendar size={18} />여행 계획 완성</span>
  </>} />
);
