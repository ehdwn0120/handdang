import { Component, type ReactNode } from "react";
import { KAKAO, diagText, mailHref, noteError } from "../lib/diag";
import { toast } from "../lib/Dialog";

/** 화면이 멈추면 흰 화면 대신 안내 */
export class Crash extends Component<{ children: ReactNode }, { err: boolean }> {
  state = { err: false };
  // 안내 화면을 그리기 전에 적어 둬야 문의 내용에 방금 난 오류가 담김
  static getDerivedStateFromError(e: unknown) { noteError("멈춤", e); return { err: true }; }
  render() {
    if (!this.state.err) return this.props.children;
    const mail = mailHref();
    return (
      <main className="crash" role="alert">
        <h1>앗, 화면이 멈췄어요</h1>
        <p>기록은 그대로 있어요. 다시 열어도 같으면 문의해 주세요.</p>
        <button className="btn btn-primary" onClick={() => { location.hash = "#/"; location.reload(); }}>다시 열기</button>
        {mail && <a className="btn" href={mail}>이메일로 문의</a>}
        {KAKAO && <a className="btn" href={KAKAO} target="_blank" rel="noopener" onClick={() => copyDiag()}>카카오톡으로 문의</a>}
      </main>
    );
  }
}

/** 카톡에는 내용을 미리 적어 줄 수 없어서 복사해 둠 (about: 신고할 글 정보) */
export function copyDiag(about?: string) {
  navigator.clipboard?.writeText(about ?? diagText()).then(() => toast(`${about ? "글" : "오류"} 정보를 복사했어요. 채팅에 붙여 넣어 주세요.`)).catch(() => {});
}
