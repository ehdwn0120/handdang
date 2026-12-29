import { back, usePop } from "../lib/router";
import { KAKAO, hasDesk, mailHref } from "../lib/diag";
import { copyDiag } from "../ui/Crash";
import { Question, X } from "../ui/bits";

/** 고객센터(한땅연구소)로 가는 줄들. about이 있으면 그 글을 신고 */
export function DeskLinks({ className, about }: { className?: string; about?: string }) {
  const mail = mailHref(about), to = about ? "신고" : "문의";
  return (
    <>
      {KAKAO && <a role="menuitem" className={className} href={KAKAO} target="_blank" rel="noopener" onClick={() => copyDiag(about)}>카카오톡으로 {to}</a>}
      {mail && <a role="menuitem" className={className} href={mail}>이메일로 {to}</a>}
    </>
  );
}

/** 오른쪽 아래(bottom이 없으면 제목 줄 오른쪽) ? 버튼: 사용 안내 · 고객센터(한땅연구소) */
export function HelpButton({ bottom }: { bottom?: string }) {
  const { on: open, open: show } = usePop("help");
  return (
    <>
      {open && <div className="help-dim" onClick={back} />}
      <div className={`help${bottom ? "" : " help-top"}`} style={{ bottom }}>
        {open && (
          <div className="help-menu card" role="menu">
            <a role="menuitem" href="./guide.html">사용 안내</a>
            {hasDesk && <><p className="help-lab" role="presentation">고객센터 <b>한땅연구소</b></p><DeskLinks /></>}
            <a role="menuitem" href="./terms.html">이용약관</a>
            <a role="menuitem" href="./privacy.html">개인정보 안내</a>
          </div>
        )}
        <button className="help-btn" aria-label={open ? "도움말 닫기" : "도움말"} aria-expanded={open} onClick={open ? back : show}>
          {open ? <X size={19} /> : <Question size={21} />}
        </button>
      </div>
    </>
  );
}
