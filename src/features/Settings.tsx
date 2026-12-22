import { useEffect, useRef, useState } from "react";
import { ask, toast } from "../lib/Dialog";
import { useSession } from "../sync/auth";
import { hasSupabase } from "../sync/supabase";
import { deleteAccount, familyNames, leave, makeInvite, migratePhotos, photoUsage, removeMember, saveMyName, syncNow, unsent, useMe, useSync, verifyPhotos, type Usage } from "../sync/sync";
import { installMode, promptInstall, useInstall } from "../lib/install";
import { InstallGuide } from "./InstallPrompt";
import { exportJSON, importJSON } from "../data/repo";
import { usePrefs } from "../lib/store";
import { getHere } from "../lib/here";
import { Seal } from "../ui/bits";
import { VERSION } from "../lib/diag";

export default function Settings({ geoVersion }: { geoVersion: string }) {
  const { author, theme, setTheme, home, setHome, nav, setNav } = usePrefs();
  const [homeMsg, setHomeMsg] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const session = useSession();
  const sync = useSync();
  const [usage, setUsage] = useState<Usage | null>(null);
  useEffect(() => { if (session) photoUsage().then(setUsage); }, [session, sync.lastSync]);
  const [mig, setMig] = useState<string | null>(null);
  async function migrate() {
    setMig("옮기는 중…");
    try {
      let r; let moved = 0; const failed = new Set<string>();
      do { r = await migratePhotos(); moved += r.moved; r.failed.forEach((f) => failed.add(f)); setMig(`${moved}장 옮김, ${r.left}장 남음…`); }
      while (r.left > failed.size && r.moved > 0);
      setMig(`${moved}장 옮겼어요${r.left ? ` · ${r.left}장은 실패 (다시 눌러 보세요)` : " · 끝"}`);
      photoUsage().then(setUsage);
    } catch (x) { setMig((x as Error).message); }
  }
  const me = useMe((s) => s.me);
  const [names, setNames] = useState<{ id: string; name: string; owner: boolean }[]>([]);
  useEffect(() => { if (me?.family_id) familyNames().then(setNames); }, [me?.family_id, me?.name]);
  const [name, setName] = useState(author);
  useEffect(() => setName(author), [author]);
  const [nameMsg, setNameMsg] = useState<string | null>(null);
  const [invite, setInvite] = useState<{ url: string; newFamily: boolean } | null>(null);
  const [famMsg, setFamMsg] = useState<string | null>(null);
  const { evt, installed } = useInstall();
  const mode = installMode(evt, installed);
  const [guide, setGuide] = useState(false);

  async function kick(n: { id: string; name: string }) {
    if (!(await ask({ title: `'${n.name}' 님을 내보낼까요?`, message: "이제 우리 가족 기록을 볼 수 없어요. 그동안 쓴 기록은 가족에 남아요.", ok: "내보내기", danger: true }))) return;
    try { await removeMember(n.id); toast(`'${n.name}' 님을 내보냈어요`); setNames(await familyNames()); } catch (x) { toast((x as Error).message); }
  }

  async function newInvite(newFamily: boolean) {
    setFamMsg(null);
    try { setInvite({ url: await makeInvite(newFamily), newFamily }); } catch (x) { setFamMsg((x as Error).message); }
  }

  async function remove(action: "delete_me" | "delete_family") {
    const what = action === "delete_me" ? "내 계정을" : "가족 전체 기록과 사진, 가족 구성원을";
    if (!(await ask({ title: `${what} 지울까요?`, message: "되돌릴 수 없어요.", ok: "지우기", danger: true }))) return;
    if (!(await ask({ title: "정말 지울까요?", message: "'백업 → 내보내기' 파일에는 글만 들어가요. 사진은 따로 저장해 두세요.", ok: "그래도 지우기", danger: true }))) return;
    try { await deleteAccount(action); } catch (x) { setFamMsg((x as Error).message); toast((x as Error).message); }
  }

  async function logout() {
    await syncNow(); // 안 올라간 게 있으면 먼저 올려 봄
    const n = await unsent();
    const ok = await ask(n
      ? { title: `아직 안 올라간 것이 ${n}개 있어요`, message: "지금 로그아웃하면 이 폰에서 지워지고 되돌릴 수 없어요. 인터넷을 확인하고 잠시 뒤에 하는 걸 권해요.", ok: "그래도 로그아웃", danger: true }
      : { title: "로그아웃할까요?", message: "이 폰에서는 기록이 비워지고, 다시 로그인하면 그대로 돌아와요.", ok: "로그아웃" });
    if (ok) await leave().catch((x) => toast((x as Error).message));
  }

  async function verify() {
    setMig("확인하는 중…");
    try {
      let r; let fixed = 0;
      do { r = await verifyPhotos(); fixed += r.repaired; } while (r.repaired && r.missing); // 한 번에 20장씩 다시 가져옴
      setMig(`${r.checked}장 확인 · ${fixed ? `${fixed}장 다시 가져옴 · ` : ""}${r.missing ? `${r.missing}장은 파일이 없어요` : "모두 있어요"}`);
    } catch (x) { setMig((x as Error).message); }
  }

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

        {sync.phase === "error" && (
          <button className="sync-alert" onClick={() => void syncNow()}><b>기록을 맞추지 못했어요</b><br />{sync.error} · 눌러서 다시 하기</button>
        )}

        {guide && mode && <InstallGuide mode={mode} onClose={() => setGuide(false)} />}

        <section className="card set-card">
          <h3>내 이름</h3>
          <p className="muted">가족에게 보이고 기록에 작게 표시돼요. 바꾸면 내가 쓴 기록에도 함께 바뀌어요.</p>
          <form style={{ display: "flex", gap: 8, marginTop: 8 }} onSubmit={async (e) => {
            e.preventDefault();
            try { await saveMyName(name); setNameMsg("저장했어요"); } catch (x) { setNameMsg((x as Error).message); }
          }}>
            <input className="input" style={{ flex: 1, minWidth: 0 }} value={name} maxLength={20} onChange={(e) => setName(e.target.value)} placeholder="예: 동주, 엄마" />
            <button className="btn" disabled={!name.trim() || name.trim() === author}>저장</button>
          </form>
          {nameMsg && <p className="muted" style={{ marginTop: 6, fontSize: 13 }}>{nameMsg}</p>}
        </section>

        {me?.family_id && (
          <section className="card set-card">
            <h3>우리 가족</h3>
            {!names.length && <p className="muted">불러오는 중…</p>}
            <ul className="fam-list">
              {names.map((n) => (
                <li key={n.id}>
                  <span>{n.name}{n.id === session?.user.id && " (나)"}</span>
                  {n.owner ? <small>가족장</small> : me.role === "owner" && <button className="link-btn" onClick={() => void kick(n)}>내보내기</button>}
                </li>
              ))}
            </ul>
            <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
              {me.role === "owner" && <button className="btn" onClick={() => newInvite(false)}>가족 초대 링크</button>}
              {(me.admin || me.open_signup) && <button className="btn" onClick={() => newInvite(true)}>새 가족 초대 링크</button>}
            </div>
            {invite && (
              <div className="invite-box">
                <p><b>{invite.newFamily ? "새 가족을 만드는 링크" : "우리 가족에 들어오는 링크"}</b> · 7일 동안 한 번만 쓸 수 있어요</p>
                <input className="input" readOnly value={invite.url} onFocus={(e) => e.target.select()} />
                <button className="btn btn-primary" style={{ width: "100%", marginTop: 8 }} onClick={() => void share(invite.url)}>보내기</button>
              </div>
            )}
            {famMsg && <p className="muted" style={{ marginTop: 6, fontSize: 13 }}>{famMsg}</p>}
          </section>
        )}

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

        {mode && (
          <section className="card set-card">
            <h3>홈 화면에 설치</h3>
            <p className="muted">아이콘을 눌러 앱처럼 열고, 인터넷이 없어도 지도와 기록을 볼 수 있어요.</p>
            <button className="btn" style={{ marginTop: 10 }} onClick={() => (mode === "android" ? void promptInstall() : setGuide(true))}>
              {mode === "android" ? "설치하기" : "설치 방법 보기"}
            </button>
          </section>
        )}

        <section className="card set-card">
          <h3>백업</h3>
          <p className="muted">기록을 파일로 저장하거나, 저장해 둔 파일을 불러와요. <b>사진은 파일에 들어가지 않아요.</b></p>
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
          <h3>동기화</h3>
          {!hasSupabase ? (
            <p className="muted">서버가 아직 연결되지 않아 이 기기에만 저장돼요.</p>
          ) : (
            <>
              <p className="sync-line">
                <span className={`sync-dot sync-${sync.phase}`} aria-hidden />
                {syncLabel(sync.phase, sync.pending, sync.lastSync)}
              </p>
              {usage && (
                <p className={usage.mine >= FAMILY_LIMIT * 0.9 ? "hint" : "muted"}>
                  우리 가족 사진 {fmtBytes(usage.mine)} / {fmtBytes(FAMILY_LIMIT)}{usage.mine >= FAMILY_LIMIT * 0.9 && " · 거의 다 찼어요"}
                  {usage.all != null && <><br />전체 가족 {fmtBytes(usage.all)} / 10GB (무료)</>}
                  {usage.supa != null && <><br />옛 저장소에 남은 파일 {fmtBytes(usage.supa)} / 1GB</>}
                </p>
              )}
              {usage?.left != null && (
                <div style={{ marginTop: 8, display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {usage.left > 0 && <button className="btn" onClick={() => void migrate()} disabled={mig?.endsWith("…")}>옛 사진 옮기기 ({usage.left}장)</button>}
                  <button className="btn" onClick={() => void verify()} disabled={mig?.endsWith("…")}>사진 빠짐없는지 확인</button>
                  {mig && <p className="muted" style={{ width: "100%" }}>{mig}</p>}
                </div>
              )}
              <div style={{ display: "flex", gap: 8, marginTop: 10, alignItems: "center", flexWrap: "wrap" }}>
                <button className="btn" onClick={() => void syncNow()} disabled={sync.phase === "syncing"}>지금 맞추기</button>
                <span className="muted" style={{ fontSize: 13, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{session?.user.email}</span>
                <button className="link-btn" onClick={() => void logout()}>로그아웃</button>
              </div>
            </>
          )}
        </section>

        {session && (
          <section className="card set-card">
            <h3>계정</h3>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button className="btn" onClick={() => void remove("delete_me")}>내 계정 지우기</button>
              {me?.role === "owner" && <button className="btn danger" onClick={() => void remove("delete_family")}>가족 전체 지우기</button>}
            </div>
            <p className="muted" style={{ marginTop: 6, fontSize: 13 }}>
              내 계정을 지우면 로그인만 사라지고 가족 기록은 남아요 (가족에 나 혼자면 기록·사진까지 지워져요).
            </p>
          </section>
        )}

        <div className="about">
          <Seal size={52} />
          <p className="serif" style={{ fontWeight: 700 }}>김가네 대동여지도</p>
          <p className="muted">행정동 경계 {geoVersion.replace(/(\d{4})(\d{2})(\d{2})/, "$1.$2.$3")} 기준 (vuski/admdongkor) · 국가 경계 Natural Earth</p>
          <p className="muted">버전 {VERSION} · <a href="./privacy.html">개인정보 안내</a></p>
        </div>
      </div>
    </main>
  );
}

const FAMILY_LIMIT = 1024 * 1024 * 1024; // 가족마다 사진 1GB (넘으면 안내만). 전체는 R2 무료 10GB

async function share(url: string) {
  const text = "김가네 대동여지도에 초대해요. 링크를 열고 이메일로 로그인해 주세요.";
  if (navigator.share) { await navigator.share({ title: "가족 지도 초대", text, url }).catch(() => {}); return; }
  await navigator.clipboard?.writeText(url).catch(() => {});
  toast("링크를 복사했어요. 카톡에 붙여 넣으세요.");
}

function syncLabel(phase: string, pending: number, last: number | null) {
  if (phase === "syncing") return "맞추는 중…";
  if (phase === "offline") return pending ? `인터넷 연결을 기다리는 중 (${pending}건 대기)` : "오프라인 — 연결되면 자동으로 맞춰요";
  if (phase === "error") return "맞추지 못했어요";
  if (pending) return `올릴 것 ${pending}건`;
  return last ? `모두 같아요 · ${ago(last)}` : "준비 중";
}
function ago(t: number) {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return "방금";
  if (s < 3600) return `${Math.round(s / 60)}분 전`;
  return new Date(t).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" });
}
function fmtBytes(n: number) {
  if (n < 1024 * 1024) return `${Math.round(n / 1024)}KB`;
  if (n >= 1024 * 1024 * 1024) return `${(n / 1024 / 1024 / 1024).toFixed(n < 10 * 1024 ** 3 ? 1 : 0).replace(/\.0$/, "")}GB`;
  return `${(n / 1024 / 1024).toFixed(n < 100 * 1024 * 1024 ? 1 : 0)}MB`;
}
