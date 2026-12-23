import { useEffect, useRef, useState, type ReactNode } from "react";
import { ask, toast } from "../lib/Dialog";
import { useSession } from "../sync/auth";
import { hasSupabase } from "../sync/supabase";
import { deleteAccount, familyNames, leave, leaveTeam, newFamilyInvite, migratePhotos, photoUsage, removeMember, saveMyName, setTeamName, teamLabel, syncNow, unsentAll, useMe, useTeams, useSync, verifyPhotos, type Usage } from "../sync/sync";
import { installMode, promptInstall, useInstall } from "../lib/install";
import { InstallGuide } from "./InstallPrompt";
import { exportJSON, importJSON } from "../data/repo";
import { usePrefs } from "../lib/store";
import { back, go, usePop } from "../lib/router";
import { Chevron, Seal } from "../ui/bits";
import { VERSION, hasDesk } from "../lib/diag";

export default function Settings({ geoVersion }: { geoVersion: string }) {
  const { author, theme, setTheme, home, nav, setNav } = usePrefs();
  const file = useRef<HTMLInputElement>(null);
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
  const teams = useTeams((s) => s.teams), many = teams.length > 1;
  const [names, setNames] = useState<{ id: string; name: string; owner: boolean }[]>([]);
  useEffect(() => { if (me?.family_id) familyNames().then(setNames); }, [me?.family_id, me?.name]);
  const [name, setName] = useState(author);
  const [editName, setEditName] = useState(false);
  const [invite, setInvite] = useState<string | null>(null);
  const [team, setTeam] = useState(""), [editTeam, setEditTeam] = useState(false);
  const { evt, installed } = useInstall();
  const mode = installMode(evt, installed);
  const guide = usePop("install"), help = usePop("help");

  async function kick(n: { id: string; name: string }) {
    if (!(await ask({ title: `'${n.name}' 님을 내보낼까요?`, message: "이제 우리 가족 기록을 볼 수 없어요. 그동안 쓴 기록은 가족에 남아요.", ok: "내보내기", danger: true }))) return;
    try { await removeMember(n.id); toast(`'${n.name}' 님을 내보냈어요`); setNames(await familyNames()); } catch (x) { toast((x as Error).message); }
  }

  async function quit() {
    if (!(await ask({ title: "이 팀에서 나갈까요?", message: "이 팀 기록을 더 볼 수 없어요. 내가 쓴 기록은 팀에 남아요.", ok: "나가기", danger: true }))) return;
    try { await leaveTeam(); } catch (x) { toast((x as Error).message); }
  }

  async function newInvite() {
    try { setInvite(await newFamilyInvite()); } catch (x) { toast((x as Error).message); }
  }

  async function remove(action: "delete_me" | "delete_family") {
    const what = action === "delete_me" ? "내 계정을" : many ? "이 팀의 모든 기록과 사진을" : "가족 전체 기록과 사진, 가족 구성원을";
    if (!(await ask({ title: `${what} 지울까요?`, message: "되돌릴 수 없어요.", ok: "지우기", danger: true }))) return;
    if (!(await ask({ title: "정말 지울까요?", message: "'백업 → 내보내기' 파일에는 글만 들어가요. 사진은 따로 저장해 두세요.", ok: "그래도 지우기", danger: true }))) return;
    try { await deleteAccount(action); } catch (x) { toast((x as Error).message); }
  }

  async function logout() {
    await syncNow(); // 안 올라간 게 있으면 먼저 올려 봄
    const n = await unsentAll();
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
    a.download = `handdang-${new Date().toISOString().slice(0, 10)}.json`;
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

        {guide.on && mode && <InstallGuide mode={mode} onClose={back} />}

        <section className="card set-card">
          <h3>나</h3>
          <Row label="이름" sub={many ? "이 팀에서만 쓰는 이름이에요" : "가족에게 보이고 기록에 표시돼요"} value={author || "정하기"} open={editName} onClick={() => { setEditName(!editName); setName(author); }} />
          {editName && (
            <form className="set-form" onSubmit={async (e) => {
              e.preventDefault();
              try { await saveMyName(name); setEditName(false); toast("이름을 바꿨어요. 내가 쓴 기록에도 함께 바뀌어요."); } catch (x) { toast((x as Error).message); }
            }}>
              <input className="input" autoFocus value={name} maxLength={20} onChange={(e) => setName(e.target.value)} placeholder="예: 동주, 엄마" aria-label="내 이름" />
              <button className="btn btn-primary" disabled={!name.trim() || name.trim() === author}>저장</button>
            </form>
          )}
        </section>

        {me?.family_id && (
          <section className="card set-card">
            <h3>우리 팀</h3>
            <Row label="팀 이름" sub="초대할 때 보여요" value={teamLabel(me.team, names.find((n) => n.owner && n.name !== "이름 없음")?.name)} open={editTeam}
              onClick={me.role === "owner" ? () => { setEditTeam(!editTeam); setTeam(me.team ?? ""); } : undefined} />
            {editTeam && (
              <form className="set-form" onSubmit={async (e) => {
                e.preventDefault();
                try { await setTeamName(team); setEditTeam(false); toast("팀 이름을 바꿨어요"); } catch (x) { toast((x as Error).message); }
              }}>
                <input className="input" autoFocus value={team} maxLength={12} onChange={(e) => setTeam(e.target.value)} placeholder="예: 김가네" aria-label="팀 이름" />
                <button className="btn btn-primary" disabled={!team.trim() || team.trim() === me.team}>저장</button>
              </form>
            )}
            {!names.length && <div className="set-row"><span className="muted">불러오는 중…</span></div>}
            {names.map((n) => (
              <div className="set-row" key={n.id}>
                <span className="set-l">{n.name}{n.id === session?.user.id && <em>나</em>}</span>
                {n.owner ? <span className="set-v">가족장</span> : me.role === "owner" && <button className="set-act" onClick={() => void kick(n)}>내보내기</button>}
              </div>
            ))}
            {me.role === "owner" && <Row label="우리 팀에 부르기" sub="우리 가족 기록을 함께 보고 칠해요" onClick={() => go({ pop: "team" })} />}
            {(many || me.admin || me.open_signup) && <Row label={many ? "다른 팀 보기" : "내 팀 하나 더 만들기"} sub={many ? `${teams.length}팀에 들어가 있어요` : "본가처럼 따로 쓰는 지도를 만들어요"} onClick={() => go({ pop: "teams" })} />}
            {(me.admin || me.open_signup) && <Row label="새 가족 초대하기" sub="다른 집에 새 지도를 만들어 줘요. 나는 못 봐요" onClick={() => void newInvite()} />}
            {many && names.length > 1 && <Row label="이 팀에서 나가기" sub="다른 팀은 그대로예요" onClick={() => void quit()} />}
            {invite && (
              <div className="invite-box">
                <p><b>새 가족을 만드는 링크</b><br />7일 동안 한 번만 쓸 수 있어요</p>
                <input className="input" readOnly value={invite} onFocus={(e) => e.target.select()} aria-label="초대 링크" />
                <button className="btn btn-primary" onClick={() => void share(invite)}>보내기</button>
              </div>
            )}
          </section>
        )}

        <section className="card set-card">
          <h3>길 안내</h3>
          <Row label="집" value={home ? home.addr ?? "저장됨" : "주소 넣기"} onClick={() => go({ home: true })} />
          <div className="set-row set-seg">
            <span className="set-l">지도 앱</span>
            <Seg value={nav} onPick={setNav} items={[["naver", "네이버 지도"], ["kakao", "카카오내비"]]} />
          </div>
        </section>

        <section className="card set-card">
          <h3>화면</h3>
          <div className="set-row set-seg">
            <span className="set-l">밝기</span>
            <Seg value={theme} onPick={setTheme} items={[["system", "자동"], ["light", "밝게"], ["dark", "어둡게"]]} />
          </div>
          {mode && <Row label="홈 화면에 설치" sub="앱처럼 열고 인터넷 없이도 볼 수 있어요" onClick={() => (mode === "android" ? void promptInstall() : guide.open())} />}
        </section>

        <section className="card set-card">
          <h3>기록 보관</h3>
          {hasSupabase ? (
            <Row label="동기화" value="지금 맞추기" onClick={() => void syncNow()} disabled={sync.phase === "syncing"}
              sub={<><i className={`sync-dot sync-${sync.phase}`} aria-hidden />{syncLabel(sync.phase, sync.pending, sync.lastSync)}</>} />
          ) : <div className="set-row"><span className="set-l">동기화<small>이 기기에만 저장돼요</small></span></div>}
          {usage && (
            <div className="set-row set-usage">
              <span className="set-l">사진 용량</span>
              <span className="set-v">{fmtBytes(usage.mine)} / {fmtBytes(FAMILY_LIMIT)}{usage.mine >= FAMILY_LIMIT * 0.9 && " · 거의 다 찼어요"}</span>
              <div className={`set-bar${usage.mine >= FAMILY_LIMIT * 0.9 ? " full" : ""}`} aria-hidden><i style={{ width: `${Math.min(100, Math.max(1.5, (usage.mine / FAMILY_LIMIT) * 100))}%` }} /></div>
            </div>
          )}
          <Row label="파일로 내보내기" sub="글만 저장돼요. 사진은 들어가지 않아요" onClick={() => void doExport()} />
          <Row label="파일에서 가져오기" onClick={() => file.current?.click()} />
          <input
            ref={file}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              try { toast(`여행 ${await importJSON(f)}개를 불러왔어요`); }
              catch (err) { toast((err as Error).message); }
              e.target.value = "";
            }}
          />
        </section>

        {session && (
          <section className="card set-card">
            <h3>계정</h3>
            <div className="set-row"><span className="set-l">이메일</span><span className="set-v">{session.user.email}</span></div>
            <Row label="로그아웃" onClick={() => void logout()} />
            <Row label="내 계정 지우기" sub={many ? "모든 팀에서 나가요. 나 혼자인 팀은 기록도 지워져요" : names.length === 1 ? "가족에 나 혼자라 기록과 사진도 지워져요" : "로그인만 사라지고 가족 기록은 남아요"} onClick={() => void remove("delete_me")} />
            {me?.role === "owner" && <Row label="가족 전체 지우기" sub={many ? "지금 보는 팀의 기록과 사진만 지워져요" : "모두의 기록과 사진이 지워져요"} danger onClick={() => void remove("delete_family")} />}
          </section>
        )}

        <section className="card set-card">
          <h3>도움말</h3>
          <Row label="사용 안내" sub="처음부터 차근차근 알려 드려요" onClick={() => location.assign("./guide.html")} />
          {hasDesk && <Row label="고객센터" value="한땅연구소" onClick={help.open} />}
        </section>

        {usage?.left != null && (
          <details className="card set-card set-admin">
            <summary>관리자 메뉴<Chevron /></summary>
            {usage.all != null && <div className="set-row"><span className="set-l">전체 가족 사진</span><span className="set-v">{fmtBytes(usage.all)} / 10GB</span></div>}
            {usage.supa != null && <div className="set-row"><span className="set-l">옛 저장소에 남은 파일</span><span className="set-v">{fmtBytes(usage.supa)}</span></div>}
            {usage.left > 0 && <Row label="옛 사진 옮기기" value={`${usage.left}장`} onClick={() => void migrate()} disabled={mig?.endsWith("…")} />}
            <Row label="사진 빠짐없는지 확인" sub={mig ?? undefined} onClick={() => void verify()} disabled={mig?.endsWith("…")} />
          </details>
        )}

        <div className="about">
          <Seal size={52} />
          <p className="serif about-name">한땅한땅</p>
          <p className="muted">행정동 경계 {geoVersion.replace(/(\d{4})(\d{2})(\d{2})/, "$1.$2.$3")} 기준 (vuski/admdongkor) · 국가 경계 Natural Earth</p>
          <p className="muted">버전 {VERSION} · <a href="./privacy.html">개인정보 안내</a></p>
        </div>
      </div>
    </main>
  );
}

/** 설정 한 줄: 왼쪽 이름(설명), 오른쪽 값과 화살표 */
function Row({ label, sub, value, onClick, danger, disabled, open }: { label: string; sub?: ReactNode; value?: ReactNode; onClick?: () => void; danger?: boolean; disabled?: boolean; open?: boolean }) {
  if (!onClick) return <div className="set-row"><span className="set-l">{label}{sub && <small>{sub}</small>}</span><span className="set-v">{value}</span></div>;
  return (
    <button className={`set-row${danger ? " danger" : ""}`} onClick={onClick} disabled={disabled} aria-expanded={open}>
      <span className="set-l">{label}{sub && <small>{sub}</small>}</span>
      {value != null && <span className="set-v">{value}</span>}
      <Chevron />
    </button>
  );
}
function Seg<T extends string>({ value, onPick, items }: { value: T | null; onPick: (v: T) => void; items: [T, string][] }) {
  return <div className="set-pick">{items.map(([v, l]) => <button key={v} aria-pressed={value === v} onClick={() => onPick(v)}>{l}</button>)}</div>;
}

const FAMILY_LIMIT = 1024 * 1024 * 1024; // 가족마다 사진 1GB (넘으면 안내만). 전체는 R2 무료 10GB

async function share(url: string) {
  const text = "한땅한땅에 초대해요. 링크를 열고 이메일로 로그인해 주세요.";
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
