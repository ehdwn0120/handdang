import { useState } from "react";
import { appLink, canOpenApp, installMode, isIOS, promptInstall, useInstall } from "../lib/install";
import { cameWith, pendingInvite } from "../sync/sync";
import { Seal, X } from "../ui/bits";
import { back, usePop, useRoute } from "../lib/router";
import { usePrefs } from "../lib/store";
import { Pane } from "../ui/Pane";
import "./install.css";

const DISMISS = "handdang-install-dismissed";

/** 지도 위 작은 설치 안내 (한 번 닫으면 안 뜸, 설정에서 다시 볼 수 있음) */
export default function InstallPrompt() {
  const { evt, installed } = useInstall();
  const [hidden, setHidden] = useState(() => localStorage.getItem(DISMISS) === "1"), toApp = canOpenApp();
  const [gone, setGone] = useState(false);
  const guide = usePop("howto");
  const mode = installMode(evt, installed);
  const route = useRoute();
  const author = usePrefs((s) => s.author);
  // 지도 첫 화면에서만, '누가 쓰나요?'에 답한 뒤에
  const onHome = route.tab === "map" && (!route.region || route.region === "KR") && !route.edit && !route.trip && !route.pick && !!author;
  if (!mode && !toApp) return null;
  const close = () => { localStorage.setItem(DISMISS, "1"); setHidden(true); };
  return (
    <>
      {toApp && onHome && (!hidden || cameWith) && !gone && (
        <div className="install-card card" role="region" aria-label="앱으로 열기">
          <Seal size={36} />
          <div className="install-text"><b>한땅한땅 앱으로 열기</b><span className="muted">앱이 있으면 바로 열려요</span></div>
          <a className="btn btn-sm btn-primary" href={appLink(cameWith ?? pendingInvite())}>열기</a>
          <button className="icon-btn" aria-label="안내 닫기" onClick={() => { close(); setGone(true); }}><X size={18} /></button>
        </div>
      )}
      {!toApp && !hidden && onHome && (
        <div className="install-card card" role="region" aria-label="앱 설치">
          <Seal size={36} />
          <div className="install-text">
            <b>홈 화면에 놓고 앱처럼 쓰기</b>
            <span className="muted">{mode === "inapp" ? "카카오톡 안에서는 설치가 안 돼요" : "주소창 없이 바로 열려요"}</span>
          </div>
          <button className="btn btn-sm btn-primary" onClick={() => (mode === "android" ? void promptInstall() : guide.open())}>
            {mode === "android" ? "설치" : "방법"}
          </button>
          <button className="icon-btn" aria-label="안내 닫기" onClick={close}><X size={18} /></button>
        </div>
      )}
      {guide.on && mode && <InstallGuide mode={mode} onClose={back} />}
    </>
  );
}

export function InstallGuide({ mode, onClose }: { mode: "ios" | "inapp" | "android"; onClose: () => void }) {
  return (
    <Pane title="홈 화면에 추가하기" onClose={onClose}>
      {mode === "inapp" ? (
        <ol>
          <li>오른쪽 아래(또는 위) <b>⋯</b> 메뉴를 눌러요.</li>
          <li><b>{isIOS ? "Safari로 열기" : "다른 브라우저로 열기"}</b>를 골라요.</li>
          <li>열린 화면에서 이 안내를 다시 따라 해요.</li>
        </ol>
      ) : mode === "ios" ? (
        <ol>
          <li>Safari 아래쪽의 <ShareIcon /> <b>공유</b> 버튼을 눌러요. <span className="muted">(주소창이 위에 있으면 위쪽)</span></li>
          <li>목록을 올려서 <b>홈 화면에 추가</b>를 눌러요.</li>
          <li>오른쪽 위 <b>추가</b>를 누르면 끝이에요.</li>
        </ol>
      ) : (
        <ol>
          <li>크롬 오른쪽 위 <b>⋮</b> 메뉴를 눌러요.</li>
          <li><b>홈 화면에 추가</b> 또는 <b>앱 설치</b>를 눌러요.</li>
        </ol>
      )}
      <p className="muted" style={{ fontSize: 13 }}>설치한 아이콘으로 열면 처음 한 번만 다시 로그인해요.</p>
      <button className="btn" style={{ width: "100%" }} onClick={onClose}>알겠어요</button>
    </Pane>
  );
}

const ShareIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ verticalAlign: "-3px" }}>
    <path d="M12 3v12M8 7l4-4 4 4" /><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
  </svg>
);
