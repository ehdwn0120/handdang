// 로그인했는데 들어간 팀이 없을 때: 내 지도를 새로 시작하거나, 받은 초대 링크로 들어감
import { useState } from "react";
import { back, usePop } from "../lib/router";
import { why } from "../lib/diag";
import { leave, NO_TEAM, startFamily, takeInvite, useSync } from "../sync/sync";
import { Pane } from "../ui/Pane";
import "./game.css";
import "./extras.css";

export default function Start({ email }: { email?: string }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState(""), [link, setLink] = useState("");
  const late = useSync((s) => (s.error === NO_TEAM ? null : s.error)), pane = usePop("start-link");
  const run = async (f: () => Promise<void>) => { setBusy(true); setErr(""); try { await f(); } catch (e) { setErr(why(e)); } setBusy(false); };
  const say = err || late;
  return (
    <main className="gate">
      <div className="invited start">
        <img src="./art/pose/pair.webp" alt="" />
        <h1>어떤 지도로<br /><em>시작할까요?</em></h1>
        <p>새로 시작하면 나만의 빈 지도가 생겨요.<br />팀원은 나중에 부를 수 있어요.</p>
        {say && !pane.on && <p className="hint" role="alert">{say}</p>}
      </div>
      <div className="gate-foot">
        <button className="btn btn-primary" disabled={busy} onClick={() => void run(startFamily)}>{busy ? "여는 중…" : "내 지도 새로 시작하기"}</button>
        <button className="btn" disabled={busy} onClick={() => { setErr(""); pane.open(); }}>초대 링크로 들어가기</button>
        <button className="link-btn start-out" onClick={() => void leave()}>{email ? `${email} 말고 ` : ""}다른 이메일로 들어가기</button>
      </div>
      {pane.on && (
        <Pane title="초대 링크로 들어가기">
          <p className="muted set-note">받은 링크를 그냥 눌러도 되고, 복사해서 여기에 붙여 넣어도 돼요.</p>
          <form className="set-form" onSubmit={(e) => { e.preventDefault(); void run(async () => { await takeInvite(link); back(); }); }}>
            <input className="input" autoFocus autoCapitalize="none" value={link} onChange={(e) => setLink(e.target.value)} placeholder="초대 링크 붙여넣기" aria-label="초대 링크" />
            <button className="btn btn-primary" disabled={busy || !link.trim()}>{busy ? "들어가는 중…" : "들어가기"}</button>
            {err && <p className="hint" role="alert">{err}</p>}
          </form>
        </Pane>
      )}
    </main>
  );
}
