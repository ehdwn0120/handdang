import { useRef, useState } from "react";
import { exportJSON, importJSON } from "../data/repo";
import { usePrefs } from "../lib/store";
import { Seal } from "../ui/bits";

export default function Settings({ geoVersion }: { geoVersion: string }) {
  const { author, setAuthor, theme, setTheme } = usePrefs();
  const file = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string | null>(null);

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
          <h3>이 휴대폰을 쓰는 사람</h3>
          <p className="muted">기록에 작게 표시돼요. 2단계에서 로그인 계정으로 바뀌어요.</p>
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

        <section className="card set-card">
          <h3>저장 위치</h3>
          <p className="muted">지금은 이 기기(브라우저)에만 저장돼요. 2단계에서 Supabase로 둘의 휴대폰이 동기화되고, 남은 저장 용량도 여기 표시돼요.</p>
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
