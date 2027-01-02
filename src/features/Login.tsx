import { why } from "../lib/diag";
import { Invited, useInviteInfo } from "./Team";
import { HelpButton } from "./Help";
import { useEffect, useRef, useState } from "react";
import { back, usePop } from "../lib/router";
import { isReview, passwordLogin, sendCode, verifyCode } from "../sync/auth";
import { goKakao, KAKAO_LOGIN, kakaoError } from "../sync/kakao";
import { appLink, canOpenApp, installMode, isStandalone, useInstall } from "../lib/install";
import { InstallGuide } from "./InstallPrompt";
import { Pane } from "../ui/Pane";
import "./login.css";
import "./game.css";

const LAST = "handdang-last-email";
// 메일을 보러 간 사이 폰이 앱을 닫아도 코드 칸에서 이어 가게, 보낸 때를 코드가 살아 있는 10분 동안 기억 (Supabase의 Email OTP Expiration과 같아야 함)
const SENT = "handdang-code-sent", LIFE = 600;
const sentAgo = () => { const s = (Date.now() - Number(localStorage.getItem(SENT) ?? 0)) / 1000; return s >= 0 && s < LIFE ? s : null; };

export default function Login() {
  const [email, setEmail] = useState(() => localStorage.getItem(LAST) ?? "");
  const [step, setStep] = useState<"start" | "email" | "code" | "password">(() => (sentAgo() != null && localStorage.getItem(LAST) ? "code" : KAKAO_LOGIN ? "start" : "email"));
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(kakaoError() || null);
  const [wait, setWait] = useState(() => Math.max(0, Math.ceil(60 - (sentAgo() ?? 60)))); // 다시 보내기까지 남은 초
  const codeRef = useRef<HTMLInputElement>(null);
  const { evt, installed } = useInstall();
  const mode = installMode(evt, installed);
  const guide = usePop("install");

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function send() {
    const e = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(e)) { setErr("이메일 주소를 확인해 주세요."); return; }
    if (isReview(e)) { setEmail(e); setErr(null); setStep("password"); return; }
    setBusy(true); setErr(null);
    try {
      await sendCode(e);
      localStorage.setItem(LAST, e);
      localStorage.setItem(SENT, String(Date.now()));
      setCode("");
      setEmail(e);
      setStep("code");
      setWait(60);
      setTimeout(() => codeRef.current?.focus(), 50);
    } catch (x) { setErr(why(x)); }
    setBusy(false);
  }

  async function kakao() {
    setBusy(true); setErr(null);
    try { await goKakao(); } catch (x) { setErr(why(x)); setBusy(false); }
  }

  async function verify(c = code) {
    if (c.length < 6) return;
    setBusy(true); setErr(null);
    try { await (step === "password" ? passwordLogin : verifyCode)(email, c); localStorage.removeItem(SENT); }
    catch (x) { setErr(why(x)); setBusy(false); }
  }

  const sheet = usePop("login");
  useEffect(() => { if (step === "code" && !sheet.on) sheet.open(); }, []); // 코드를 기다리던 중이면 바로 그 칸으로
  const invited = !!localStorage.getItem("handdang-invite"), toApp = canOpenApp(), info = useInviteInfo();

  return (
    <main className="gate">
      {info ? <Invited info={info} /> : <div className="gate-home">
        <h1><img className="gate-art" src="./art/cover.webp" alt="한땅한땅" width={1086} height={1225} /></h1>
        <p><b>다녀온 곳이 <br />지도에 칠해져요</b>사진을 넣으면 날짜와 장소를 찾아 줘요</p>
      </div>}
      <div className="gate-foot">
        {!info && invited && <p className="gate-sub">한땅한땅에 초대받았어요!</p>}
        {toApp && <a className="btn btn-primary" href={appLink(localStorage.getItem("handdang-invite"))}>앱으로 열기</a>}
        <button className={`btn ${toApp ? "" : "btn-primary"}`} onClick={sheet.open}>{toApp ? "웹에서 시작하기" : "시작하기"}</button>
      </div>
      <HelpButton />
      {sheet.on && (
        <Pane label="로그인" className="" title={step === "start" ? "어떻게 들어갈까요?" : step === "email" ? "이메일로 시작해요" : step === "code" ? "코드를 넣어 주세요" : "비밀번호 (Password)"}>
        {step === "start" ? (
          <div className="login-ways">
            <button className="kakao-btn" disabled={busy} onClick={() => void kakao()}>
              <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3C6.5 3 2 6.5 2 10.8c0 2.8 1.9 5.2 4.7 6.6l-1 3.7c-.1.4.3.7.6.5l4.4-2.9 1.3.1c5.5 0 10-3.5 10-7.9S17.5 3 12 3Z" /></svg>
              {busy ? "카카오를 여는 중…" : "카카오 로그인"}
            </button>
            <button className="btn" disabled={busy} onClick={() => { setErr(null); setStep("email"); }}>이메일로 하기</button>
            {!err && <p className="muted">이메일로 쓰고 있었다면 이번에도 이메일로 들어와 주세요. 설정에서 카카오를 연결할 수 있어요.</p>}
          </div>
        ) : step === "email" ? (
          <form onSubmit={(e) => { e.preventDefault(); void send(); }}>
            <label className="field">
              <span>이메일</span>
              <input
                className="input"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
              />
            </label>
            <button className="btn btn-primary" disabled={busy} style={{ width: "100%", marginTop: 14 }}>
              {busy ? "보내는 중…" : "로그인 코드 받기"}
            </button>
          </form>
        ) : step === "password" ? (
          <form onSubmit={(e) => { e.preventDefault(); void verify(); }}>
            <label className="field">
              <span>{email}</span>
              <input className="input" type="password" autoComplete="current-password" autoFocus value={code} onChange={(e) => setCode(e.target.value)} required />
            </label>
            <button className="btn btn-primary" disabled={busy || code.length < 6} style={{ width: "100%", marginTop: 14 }}>
              {busy ? "확인 중…" : "들어가기 (Sign in)"}
            </button>
          </form>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); void verify(); }}>
            <p className="login-sent"><b>{email}</b>으로 보낸 숫자 8자리를 넣어 주세요.<br />코드는 10분 동안 쓸 수 있어요.<br /><span className="muted">메일이 안 보이면 스팸함도 확인해 주세요. 새 코드를 받으면 먼저 온 코드는 못 써요.</span></p>
            <label className="field">
              <span>코드</span>
              <input
                ref={codeRef}
                className="input login-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]*"
                maxLength={10}
                value={code}
                onChange={(e) => {
                  const c = e.target.value.replace(/\D/g, "").slice(0, 8);
                  setCode(c);
                  if (c.length === 8) void verify(c);
                }}
                placeholder="12345678"
              />
            </label>
            <button className="btn btn-primary" disabled={busy || code.length < 8} style={{ width: "100%", marginTop: 14 }}>
              {busy ? "확인 중…" : "들어가기"}
            </button>
            <div className="login-row">
              <button type="button" className="link-btn" onClick={() => { localStorage.removeItem(SENT); setStep("email"); setCode(""); setErr(null); }}>이메일 바꾸기</button>
              <button type="button" className="link-btn" disabled={wait > 0 || busy} onClick={() => void send()}>
                {wait > 0 ? "1분 뒤 다시 보낼 수 있어요" : "코드 다시 보내기"}
              </button>
            </div>
          </form>
        )}
        {err && <p className="hint" role="alert">{err}</p>}
      {mode && !toApp && !isStandalone() && (
        <p className="login-install muted">
          {mode === "inapp"
            ? "카카오톡 안에서 열었다면 먼저 Safari·Chrome으로 열어 주세요."
            : mode === "ios"
              ? "아이폰은 홈 화면에 먼저 추가한 뒤 그 아이콘에서 로그인하면 한 번으로 끝나요."
              : "홈 화면에 설치해 두면 앱처럼 열려요."}{" "}
          <button className="link-btn" onClick={() => guide.open()}>방법 보기</button>
        </p>
      )}
        </Pane>
      )}
      {guide.on && mode && <InstallGuide mode={mode} onClose={back} />}
    </main>
  );
}
