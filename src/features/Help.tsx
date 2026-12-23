import { back, usePop } from "../lib/router";
import { KAKAO, mailHref } from "../lib/diag";
import { copyDiag } from "../ui/Crash";
import { Question, X } from "../ui/bits";


/** 오른쪽 아래(bottom이 없으면 제목 줄 오른쪽) ? 버튼: 이메일 문의 · 오픈채팅 문의 */
export function HelpButton({ bottom }: { bottom?: string }) {
  const { on: open, open: show } = usePop("help");
  const mail = open ? mailHref() : null;
  return (
    <>
      {open && <div className="help-dim" onClick={back} />}
      <div className={`help${bottom ? "" : " help-top"}`} style={{ bottom }}>
        {open && (
          <div className="help-menu card" role="menu">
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
