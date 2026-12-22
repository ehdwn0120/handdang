import { useEffect, useRef, useState } from "react";

import { back, usePop } from "../lib/router";
import { KAKAO, mailHref } from "../lib/diag";
import { copyDiag } from "../ui/Crash";
import { Question, X } from "../ui/bits";

const CARDS = Array.from({ length: 20 }, (_, i) => `./guide/cards/${String(i + 1).padStart(2, "0")}.jpg`);
const SEEN = "kimgane-tutorial";

/** 오른쪽 아래(bottom이 없으면 제목 줄 오른쪽) ? 버튼: 가이드 보기 · 이메일 문의 · 오픈채팅 문의 */
export function HelpButton({ bottom }: { bottom?: string }) {
  const { on: open, open: show } = usePop("help");
  const mail = open ? mailHref() : null;
  return (
    <>
      {open && <div className="help-dim" onClick={back} />}
      <div className={`help${bottom ? "" : " help-top"}`} style={{ bottom }}>
        {open && (
          <div className="help-menu card" role="menu">
            <a role="menuitem" href="./guide/index.html">📖 가이드 보기</a>
            {mail && <a role="menuitem" href={mail}>✉️ 이메일로 문의</a>}
            {KAKAO && <a role="menuitem" href={KAKAO} target="_blank" rel="noopener" onClick={copyDiag}>💬 카카오톡으로 문의</a>}
            <a role="menuitem" href="./privacy.html">🔒 개인정보 안내</a>
          </div>
        )}
        <button className="help-btn" aria-label={open ? "도움말 닫기" : "도움말"} aria-expanded={open} onClick={open ? back : show}>
          {open ? <X size={19} /> : <Question size={21} />}
        </button>
      </div>
    </>
  );
}

/** 로그인 후 한 번 보여 주는 카드 튜토리얼 */
export function Tutorial() {
  const [show, setShow] = useState(() => !localStorage.getItem(SEEN));
  const [i, setI] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  const done = () => { localStorage.setItem(SEEN, "1"); setShow(false); };
  const to = (n: number) => strip.current?.scrollTo({ left: n * strip.current.clientWidth, behavior: "smooth" });
  useEffect(() => {
    const el = strip.current; if (!el) return;
    const on = () => setI(Math.round(el.scrollLeft / el.clientWidth));
    el.addEventListener("scroll", on, { passive: true });
    return () => el.removeEventListener("scroll", on);
  }, [show]);
  if (!show) return null;
  const last = i === CARDS.length - 1;
  return (
    <div className="tut" role="dialog" aria-label="사용 안내">
      <div className="tut-top">
        <span>{i + 1} / {CARDS.length}</span>
        <button className="link-btn" onClick={done}>건너뛰기</button>
      </div>
      <div className="tut-body">
        <div className="tut-strip" ref={strip}>
          {CARDS.map((src, k) => (
            <div className="tut-slide" key={src}>
              <img src={src} alt={`안내 ${k + 1}`} loading={k < 2 ? "eager" : "lazy"} />
            </div>
          ))}
        </div>
        {i > 0 && <button className="tut-arrow l" aria-label="이전" onClick={() => to(i - 1)}>‹</button>}
        {!last && <button className="tut-arrow r" aria-label="다음" onClick={() => to(i + 1)}>›</button>}
      </div>
      <div className="tut-foot">
        {last ? <button className="btn btn-primary" onClick={done}>시작하기</button> : <p>옆으로 밀어서 넘겨요</p>}
      </div>
    </div>
  );
}
