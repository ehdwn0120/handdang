import { useEffect, useRef, useState } from "react";
import { useSession, signOut } from "../sync/auth";
import { hasSupabase } from "../sync/supabase";
import { photoUsage, syncNow, useSync } from "../sync/sync";
import { installMode, promptInstall, useInstall } from "../lib/install";
import { InstallGuide } from "./InstallPrompt";
import { exportJSON, importJSON } from "../data/repo";
import { usePrefs } from "../lib/store";
import { getHere } from "../lib/here";
import { Seal } from "../ui/bits";

export default function Settings({ geoVersion }: { geoVersion: string }) {
  const { author, setAuthor, theme, setTheme, home, setHome, nav, setNav } = usePrefs();
  const [homeMsg, setHomeMsg] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const session = useSession();
  const sync = useSync();
  const [usage, setUsage] = useState<number | null>(null);
  useEffect(() => { if (session) photoUsage().then(setUsage); }, [session, sync.lastSync]);
  const { evt, installed } = useInstall();
  const mode = installMode(evt, installed);
  const [guide, setGuide] = useState(false);

  async function doExport() {
    const blob = await exportJSON();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `kimgane-map-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <main className="page paper under-tabs">
      <div className="page-inner">
        <div className="page-bar"><h1 className="page-title" style={{ paddingLeft: 8 }}>설정</h1></div>

        <section className="card set-card">
          <h3>동기화</h3>
          {!hasSupabase ? (
            <p className="muted">서버가 아직 연결되지 않아 이 기기에만 저장돼요.</p>
          ) : (
            <>
              <p className="sync-line">
                <span className={`sync-dot sync-${sync.phase}`} aria-hidden />
                {syncLabel(sync.phase, sync.pending, sync.lastSync)}
              </p>
              {sync.error && sync.phase === "error" && <p className="hint">{sync.error}</p>}
              {usage != null && <p className="muted">사진 저장 공간 {fmtBytes(usage)} / 1GB (무료)</p>}
              <div style={{ display: "flex", gap: 8, marginTop: 10, alignItems: "center", flexWrap: "wrap" }}>
                <button className="btn" onClick={() => void syncNow()} disabled={sync.phase === "syncing"}>지금 맞추기</button>
                <span className="muted" style={{ fontSize: 13, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{session?.user.email}</span>
                <button className="link-btn" onClick={() => { if (confirm("로그아웃할까요? 이 기기의 기록은 그대로 남아요.")) void signOut(); }}>로그아웃</button>
              </div>
            </>
          )}
        </section>

        {mode && (
          <section className="card set-card">
            <h3>홈 화면에 설치</h3>
            <p className="muted">아이콘을 눌러 앱처럼 열고, 인터넷이 없어도 지도와 기록을 볼 수 있어요.</p>
            <button className="btn" style={{ marginTop: 10 }} onClick={() => (mode === "android" ? void promptInstall() : setGuide(true))}>
              {mode === "android" ? "설치하기" : "설치 방법 보기"}
            </button>
          </section>
        )}
        {guide && mode && <InstallGuide mode={mode} onClose={() => setGuide(false)} />}

        <section className="card set-card">
          <h3>이 휴대폰을 쓰는 사람</h3>
          <p className="muted">기록에 작게 표시돼요.</p>
          <div className="seg">
            {["남편", "아내"].map((n) => (
              <button key={n} aria-pressed={author === n} onClick={() => setAuthor(n)}>{n}</button>
            ))}
          </div>
          <input className="input" style={{ marginTop: 8 }} value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="직접 쓰기 (예: 이름)" />
        </section>

        <section className="card set-card">
          <h3>화면</h3>
          <div className="seg">
            {([["system", "기기 설정"], ["light", "밝게"], ["dark", "어둡게"]] as const).map(([v, l]) => (
              <button key={v} aria-pressed={theme === v} onClick={() => setTheme(v)}>{l}</button>
            ))}
          </div>
        </section>

        <section className="card set-card">
          <h3>길 안내</h3>
          <p className="muted">추천 화면의 '가는 길'에서 쓰여요.</p>
          <div className="seg">
            {([["naver", "네이버 지도"], ["kakao", "카카오내비"]] as const).map(([v, l]) => (
              <button key={v} aria-pressed={nav === v} onClick={() => setNav(v)}>{l}</button>
            ))}
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 10, alignItems: "center", flexWrap: "wrap" }}>
            <button className="btn" onClick={async () => {
              setHomeMsg("위치를 찾는 중…");
              const p = await getHere();
              if (p) { setHome(p); setHomeMsg("집으로 저장했어요"); } else setHomeMsg("위치를 알 수 없어요. 위치 권한을 켜 주세요.");
            }}>지금 위치를 집으로 저장</button>
            {home && <button className="link-btn" onClick={() => { setHome(null); setHomeMsg(null); }}>집 지우기</button>}
          </div>
          <p className="muted" style={{ marginTop: 6, fontSize: 13 }}>{homeMsg ?? (home ? "집이 저장돼 있어요" : "집이 아직 없어요")}</p>
        </section>

        <section className="card set-card">
          <h3>백업</h3>
          <p className="muted">모든 기록을 JSON 파일로 저장하거나, 저장해 둔 파일을 불러와요. 같은 기록은 더 최근 것으로 합쳐져요.</p>
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <button className="btn" onClick={doExport}>내보내기</button>
            <button className="btn" onClick={() => file.current?.click()}>가져오기</button>
            <input
              ref={file}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                try { setMsg(`여행 ${await importJSON(f)}개를 불러왔어요`); }
                catch (err) { setMsg((err as Error).message); }
                e.target.value = "";
              }}
            />
          </div>
          {msg && <p className="hint" style={{ marginTop: 8 }}>{msg}</p>}
        </section>


        <div className="about">
          <Seal size={52} />
          <p className="serif" style={{ fontWeight: 700 }}>김가네 대동여지도</p>
          <p className="muted">행정동 경계 {geoVersion.replace(/(\d{4})(\d{2})(\d{2})/, "$1.$2.$3")} 기준 (vuski/admdongkor) · 국가 경계 Natural Earth</p>
        </div>
      </div>
    </main>
  );
}

function syncLabel(phase: string, pending: number, last: number | null) {
  if (phase === "syncing") return "맞추는 중…";
  if (phase === "offline") return pending ? `인터넷 연결을 기다리는 중 (${pending}건 대기)` : "오프라인 — 연결되면 자동으로 맞춰요";
  if (phase === "error") return "맞추지 못했어요";
  if (pending) return `올릴 것 ${pending}건`;
  return last ? `둘 다 같아요 · ${ago(last)}` : "준비 중";
}
function ago(t: number) {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return "방금";
  if (s < 3600) return `${Math.round(s / 60)}분 전`;
  return new Date(t).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" });
}
function fmtBytes(n: number) {
  if (n < 1024 * 1024) return `${Math.round(n / 1024)}KB`;
  return `${(n / 1024 / 1024).toFixed(n < 100 * 1024 * 1024 ? 1 : 0)}MB`;
}
