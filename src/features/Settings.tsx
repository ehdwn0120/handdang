import { useEffect, useRef, useState } from "react";
import { ask, toast } from "../lib/Dialog";
import { useSession } from "../sync/auth";
import { goKakao, KAKAO_LOGIN } from "../sync/kakao";
import { hasSupabase } from "../sync/supabase";
import { savePhotos, stopSaving, teamPhotos, useSaving } from "../sync/savePhotos";
import { backupDays, backupInfo, backupRestore, deleteAccount, familyNames, giveOwner, leave, leaveTeam, newFamilyInvite, migratePhotos, photoUsage, removeMember, saveMyName, setTeamName, teamLabel, syncNow, unsentAll, useMe, useTeams, useSync, verifyPhotos, type Usage } from "../sync/sync";
import { installMode, promptInstall, useInstall } from "../lib/install";
import { InstallGuide } from "./InstallPrompt";
import { exportJSON, importJSON, KEEP_MS, restoreTrip, useTrash } from "../data/repo";
import { fmtRange, usePrefs } from "../lib/store";
import { back, go, usePop, useRoute } from "../lib/router";
import { Chevron, Edit, Seal } from "../ui/bits";
import { Pane, Row, Seg } from "../ui/Pane";
import { DeskLinks } from "./Help";
import { OtherTeam, People, TeamList } from "./Teams";
import { TeamFace, TeamPicPane } from "./TeamPic";
import { unhide, useHidden } from "../lib/hide";
import { famNow } from "../data/scope";
import { canPush, usePush } from "../sync/push";
import { PushPane } from "./PushPane";
import { VERSION, hasDesk, why } from "../lib/diag";
import { isApp, saveFile } from "../lib/native";

export default function Settings({ geoVersion }: { geoVersion: string }) {
  const { author, theme, setTheme, color, setColor, home, nav, setNav } = usePrefs();
  const file = useRef<HTMLInputElement>(null);
  const trash = useTrash();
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
    } catch (x) { setMig(why(x)); }
  }
  const me = useMe((s) => s.me);
  const teams = useTeams((s) => s.teams), many = teams.length > 1, pic = teams.find((t) => t.id === famNow())?.pic;
  const [names, setNames] = useState<{ id: string; name: string; owner: boolean }[]>([]);
  useEffect(() => { if (me?.family_id) familyNames().then(setNames); }, [me?.family_id, me?.name]);
  const push = usePush(), hidden = useHidden();
  const [name, setName] = useState(author);
  const pop = useRoute().pop;
  const [invite, setInvite] = useState<string | null>(null);
  const [team, setTeam] = useState(""), [editTeam, setEditTeam] = useState(false);
  const { evt, installed } = useInstall();
  const mode = installMode(evt, installed);
  const limit = me?.photo_max ?? FAMILY_LIMIT;
  const guide = usePop("install"), help = usePop("help");

  async function kick(n: { id: string; name: string }) {
    if (!(await ask({ title: `'${n.name}' 님을 내보낼까요?`, message: "이제 이 팀 기록을 볼 수 없어요. 그동안 쓴 기록은 팀에 남아요.", ok: "내보내기", danger: true }))) return;
    try { await removeMember(n.id); toast(`'${n.name}' 님을 내보냈어요`); setNames(await familyNames()); } catch (x) { toast(why(x)); }
  }

  const label = teamLabel(me?.team, names.find((n) => n.owner && n.name !== "이름 없음")?.name);

  async function hand(n: { id: string; name: string }) {
    if (!(await ask({ title: `'${n.name}' 님에게 팀장을 넘길까요?`, message: `나는 팀원이 돼요. 초대, 내보내기, 이 팀 기록 모두 지우기는 새 팀장이 해요. 되돌리려면 새 팀장이 다시 넘겨줘야 해요.${me?.team ? "" : ` 팀 이름도 '${teamLabel("", n.name)}'으로 바뀌어요.`}`, ok: "넘기기" }))) return;
    try { await giveOwner(n.id); toast(`이제 '${n.name}' 님이 팀장이에요`); setNames(await familyNames()); back(); } catch (x) { toast(why(x)); }
  }

  const [look, setLook] = useState<string>();
  useEffect(() => { if (!pop) setLook(undefined); }, [pop]);
  const saving = useSaving();
  const [bak, setBak] = useState<Awaited<ReturnType<typeof backupInfo>>>(null), [days, setDays] = useState<{ day: string; bytes: number }[] | string>("불러오는 중…");
  useEffect(() => { if (pop === "set-data" && me?.admin) void backupInfo().then(setBak); }, [pop, me?.admin]);
  useEffect(() => { if (pop === "set-backup") void backupDays().then((d) => setDays(d.length ? d : "아직 백업이 없어요"), (x) => setDays(why(x))); }, [pop]);

  const other = teams.find((t) => t.id === look && t.id !== famNow()); // 팀 관리에서 고른 다른 팀

  const heir = me?.role === "owner" && names.find((n) => !n.owner); // 팀장이 빠지면 될 사람: 서버(leave_team, account)와 같은 순서
  async function quit() {
    if (!(await ask({ title: `${label}에서 나갈까요?`, message: `이 팀 기록을 더 볼 수 없어요. 내가 쓴 기록은 팀에 남아요.${heir ? ` 팀장은 가장 먼저 들어온 '${heir.name}' 님이 돼요. 다른 사람에게 주려면 팀장 넘기기를 먼저 해 주세요.` : ""}`, ok: "나가기", danger: true }))) return;
    try { await leaveTeam(); } catch (x) { toast(why(x)); }
  }

  async function newInvite() {
    try { setInvite(await newFamilyInvite()); } catch (x) { toast(why(x)); }
  }

  async function remove(action: "delete_me" | "delete_family") {
    const what = action === "delete_me" ? "내 계정을" : `${label}의 기록과 사진을 모두`;
    if (!(await ask({ title: `${what} 지울까요?`, message: action === "delete_me" ? `되돌릴 수 없어요.${heir ? ` ${label}의 팀장은 가장 먼저 들어온 '${heir.name}' 님이 돼요.` : ""}` : "팀도 없어져서 함께하는 사람 모두 볼 수 없게 돼요. 되돌릴 수 없어요.", ok: "지우기", danger: true }))) return;
    if (!(await ask({ title: "정말 지울까요?", message: "'파일로 내보내기'에는 글만 들어가요. 사진은 따로 저장해 두세요.", ok: "그래도 지우기", danger: true }))) return;
    try { await deleteAccount(action); } catch (x) { toast(why(x)); }
  }

  async function logout() {
    await syncNow(); // 안 올라간 게 있으면 먼저 올려 봄
    const n = await unsentAll();
    const ok = await ask(n
      ? { title: `아직 안 올라간 것이 ${n}개 있어요`, message: "지금 로그아웃하면 이 폰에서 지워지고 되돌릴 수 없어요. 인터넷을 확인하고 잠시 뒤에 하는 걸 권해요.", ok: "그래도 로그아웃", danger: true }
      : { title: "로그아웃할까요?", message: "이 폰에서는 기록이 비워지고, 다시 로그인하면 그대로 돌아와요.", ok: "로그아웃" });
    if (ok) await leave().catch((x) => toast(why(x)));
  }

  async function verify() {
    setMig("확인하는 중…");
    try {
      let r; let fixed = 0;
      do { r = await verifyPhotos(); fixed += r.repaired; } while (r.repaired && r.missing); // 한 번에 20장씩 다시 가져옴
      setMig(`${r.checked}장 확인 · ${fixed ? `${fixed}장 다시 가져옴 · ` : ""}${r.missing ? `${r.missing}장은 파일이 없어요` : "모두 있어요"}`);
    } catch (x) { setMig(why(x)); }
  }

  async function doExport() {
    try {
      if (await saveFile(await exportJSON(), `handdang-${new Date().toISOString().slice(0, 10)}.json`)) toast("다운로드 폴더에 저장했어요");
    } catch (x) { toast(why(x)); }
  }

  async function photosOut() {
    const list = await teamPhotos();
    if (!list.length) return toast("아직 사진이 없어요");
    if (!isApp && list.length > 1 && !await ask({ title: `사진 ${list.length}장을 받을까요?`, message: `모두 ${fmtBytes(list.reduce((n, m) => n + m.bytes, 0))}쯤이에요. 압축 파일로 저장되고, 많으면 여러 개로 나뉘어요.`, ok: "받기" })) return;
    if (isApp && !await ask({ title: `사진 ${list.length}장을 사진첩에 저장할까요?`, message: `모두 ${fmtBytes(list.reduce((n, m) => n + m.bytes, 0))}쯤이에요. 다 될 때까지 앱을 켜 두세요. 다시 저장하면 사진첩에 두 장씩 생겨요.`, ok: "저장" })) return;
    try {
      const { saved, failed } = await savePhotos(list);
      toast(failed ? `${saved}장 저장했어요. ${failed}장은 못 받았으니 인터넷을 확인해 주세요` : `사진 ${saved}장을 저장했어요`);
    } catch (x) { toast(why(x)); }
  }

  async function bring(day: string) {
    if (!(await ask({ title: `${fmtRange(day, null)} 사본에서 되살릴까요?`, message: `${label}에서 없어진 기록만 다시 넣어요. 지금 있는 기록은 그대로예요.`, ok: "되살리기" }))) return;
    try { const n = await backupRestore(day); toast(n ? `여행 ${n}개를 되살렸어요` : "없어진 기록이 없어요"); void syncNow(); } catch (x) { toast(why(x)); }
  }

  const saved = !hasSupabase ? "이 폰에만" : savedLabel(sync.phase, sync.pending, sync.lastSync);
  return (
    <main className="page under-tabs">
      <div className="page-inner">
        <div className="page-bar"><h1 className="page-title" style={{ paddingLeft: 8 }}>설정</h1></div>

        {sync.phase === "error" && (
          <button className="sync-alert" onClick={() => void syncNow()}><b>기록을 맞추지 못했어요</b><br />{sync.error}<br />눌러서 다시 하기</button>
        )}

        {guide.on && mode && <InstallGuide mode={mode} onClose={back} />}

        {me?.family_id && (
          <section className="card set-card set-team">
            <div className="team-head">
              {/* pic이 없으면 서버가 아직 준비 안 된 것(team-pic.sql) → 고르는 버튼 숨김 */}
              {pic == null ? <TeamFace size={72} /> : <button className="team-pic" aria-label="팀 사진 바꾸기" onClick={() => go({ pop: "set-pic" })}><TeamFace pic={pic} size={72} /><i><Edit size={14} /></i></button>}
              <div><h2>{label}</h2>{names.length ? <button className="team-who" onClick={() => go({ pop: "set-who" })}>팀원 {names.length}명 보기<Chevron /></button> : <p className="muted">불러오는 중…</p>}</div>
            </div>
            <div className="set-btns">
              {me.role === "owner" && <button className="btn btn-soft" onClick={() => go({ pop: "team" })}>이 팀에 초대</button>}
              <button className="btn" onClick={() => go({ pop: "set-team" })}>팀 관리</button>
            </div>
          </section>
        )}

        <section className="card set-card">
          <Row label="내 이름" value={author || "정하기"} onClick={() => { setName(author); go({ pop: "set-me" }); }} />
          <Row label="길 안내" value={[home && "집", nav && NAV[nav]].filter(Boolean).join(" · ") || "정하기"} onClick={() => go({ pop: "set-nav" })} />
          {push.ready && (canPush() || mode) && <Row label="새 기록 알림" value={push.on ? "켜짐" : canPush() ? "꺼짐" : "설치하면 돼요"} onClick={() => (canPush() ? go({ pop: "set-push" }) : guide.open())} />}
          <Row label="화면 색" value={`${COLOR[color]}, ${THEME[theme]}`} onClick={() => go({ pop: "set-view" })} />
          <Row label="기록 보관" value={<>{hasSupabase && <i className={`sync-dot sync-${sync.phase}`} />}{saved}</>} onClick={() => go({ pop: "set-data" })} />
          {trash.length > 0 && <Row label="지운 기록" value={`${trash.length}개`} onClick={() => go({ pop: "set-trash" })} />}
          {session && <Row label="계정" onClick={() => go({ pop: "set-account" })} />}
        </section>

        <section className="card set-card">
          <Row label="사용 안내" onClick={() => location.assign("./guide.html")} />
          {hasDesk && <Row label="고객센터" value="한땅연구소" onClick={help.open} />}
          {mode && <Row label="홈 화면에 설치" onClick={() => (mode === "android" ? void promptInstall() : guide.open())} />}
          {(me?.admin || me?.open_signup) && <Row label="다른 집에 앱 소개하기" onClick={() => go({ pop: "set-share" })} />}
        </section>

        <p className="set-foot muted"><button onClick={() => go({ pop: "set-about" })}>앱 정보</button> · <a href="./terms.html">이용약관</a> · <a href="./privacy.html">개인정보 안내</a></p>

        {pop === "set-me" && (
          <Pane title="내 이름">
            <p className="muted set-note">{many ? `${label}에서만 쓰는 이름이에요. 기록에 작게 표시돼요.` : "팀원에게 보이고 기록에 작게 표시돼요."}</p>
            <form className="set-form" onSubmit={async (e) => {
              e.preventDefault();
              try { await saveMyName(name); back(); toast("이름을 바꿨어요. 내가 쓴 기록에도 함께 바뀌어요."); } catch (x) { toast(why(x)); }
            }}>
              <input className="input" autoFocus value={name} maxLength={20} onChange={(e) => setName(e.target.value)} placeholder="예: 동주, 엄마" aria-label="내 이름" />
              <button className="btn btn-primary" disabled={!name.trim() || name.trim() === author}>저장</button>
            </form>
          </Pane>
        )}

        {pop === "set-pic" && pic != null && <TeamPicPane />}

        {pop === "set-who" && <Pane title={`팀원 ${names.length}명`}><People list={names} mine={session?.user.id} /></Pane>}

        {pop === "set-boss" && me?.role === "owner" && (
          <Pane title="누구에게 팀장을 넘길까요?">{names.filter((n) => !n.owner).map((n) => <Row key={n.id} label={n.name} sub={n.name === "이름 없음" && "이름을 정한 뒤에 넘길 수 있어요"} disabled={n.name === "이름 없음"} onClick={() => void hand(n)} />)}</Pane>
        )}

        {pop === "set-team" && me?.family_id && (
          <Pane title="팀 관리">
            {many && <><TeamList picked={other?.id ?? famNow() ?? undefined} onPick={setLook} /><hr /></>}
            {other ? <OtherTeam team={other} mine={session?.user.id} /> : <>
            <Row label="팀 이름" value={label} open={editTeam} onClick={me.role === "owner" ? () => { setEditTeam(!editTeam); setTeam(me.team ?? ""); } : undefined} />
            {editTeam && (
              <form className="set-form" onSubmit={async (e) => {
                e.preventDefault();
                try { await setTeamName(team); setEditTeam(false); toast("팀 이름을 바꿨어요"); } catch (x) { toast(why(x)); }
              }}>
                <input className="input" autoFocus value={team} maxLength={12} onChange={(e) => setTeam(e.target.value)} placeholder="예: 김가네" aria-label="팀 이름" />
                <button className="btn btn-primary" disabled={!team.trim() || team.trim() === me.team}>저장</button>
              </form>
            )}
            <h3>팀원{names.length > 0 && ` ${names.length}명`}</h3>
            {!names.length && <div className="set-row"><span className="muted">불러오는 중…</span></div>}
            <People list={names} mine={session?.user.id} onKick={me.role === "owner" ? (n) => void kick(n) : undefined} />
            {hidden.length > 0 && <h3>글을 숨긴 사람</h3>}
            {hidden.map((n) => <div className="set-row" key={n}><span className="set-l">{n}</span><button className="set-act" onClick={() => { unhide(n); toast(`'${n}' 님 글이 다시 보여요`); }}>다시 보기</button></div>)}
            {!many && (me.admin || me.open_signup) && <><hr /><TeamList /></>}
            {((many && names.length > 1) || me.role === "owner") && <hr />}
            {heir && <Row label="팀장 넘기기" onClick={() => go({ pop: "set-boss" })} />}
            {many && names.length > 1 && <Row label="이 팀에서 나가기" onClick={() => void quit()} />}
            {me.role === "owner" && <Row label="이 팀 기록 모두 지우기" danger onClick={() => void remove("delete_family")} />}
            </>}
          </Pane>
        )}

        {pop === "set-nav" && (
          <Pane title="길 안내">
            <Row label="집" value={home ? home.addr ?? "저장됨" : "주소 넣기"} onClick={() => go({ home: true })} />
            <div className="set-row set-seg">
              <span className="set-l">지도 앱</span>
              <Seg value={nav} onPick={setNav} items={Object.entries(NAV) as [keyof typeof NAV, string][]} />
            </div>
          </Pane>
        )}

        {pop === "set-push" && <PushPane />}
        {pop === "set-view" && (
          <Pane title="화면 색">
            <div className="cat-pick color-pick" role="group" aria-label="지도 색">
              {(Object.keys(COLOR) as (keyof typeof COLOR)[]).map((c) => <span key={c} data-color={c}><button aria-pressed={c === color} aria-label={COLOR[c]} onClick={() => setColor(c)}><i className="land" /></button>{COLOR[c]}</span>)}
            </div>
            <div className="set-row set-seg"><Seg value={theme} onPick={setTheme} items={Object.entries(THEME) as [keyof typeof THEME, string][]} /></div>
            <p className="muted set-note">자동은 폰 설정을 따라가요. 색은 이 폰에서만 바뀌어요.</p>
          </Pane>
        )}

        {pop === "set-data" && (
          <Pane title="기록 보관">
            {hasSupabase ? (
              <Row label={saved} value="다시 맞추기" onClick={() => void syncNow()} disabled={sync.phase === "syncing"} sub={savedSub(sync.phase, sync.lastSync)} />
            ) : <div className="set-row"><span className="set-l">이 폰에만 저장돼요</span></div>}
            {usage && (
              <div className="set-row set-usage">
                <span className="set-l">사진 용량</span>
                <span className="set-v">{fmtBytes(usage.mine)} / {fmtBytes(limit)}{usage.mine >= limit * 0.9 && " · 거의 다 찼어요"}</span>
                <div className={`set-bar${usage.mine >= limit * 0.9 ? " full" : ""}`} aria-hidden><i style={{ width: `${Math.min(100, Math.max(1.5, (usage.mine / limit) * 100))}%` }} /></div>
              </div>
            )}
            <hr />
            {saving.at !== null
              ? <Row label="사진을 저장하는 중…" value="멈추기" sub={`${saving.at} / ${saving.all}장`} onClick={stopSaving} />
              : <Row label="우리 팀 사진 모두 저장" sub={isApp ? "이 폰 사진첩에 넣어요" : "압축 파일로 받아요"} onClick={() => void photosOut()} />}
            <Row label="파일로 내보내기" sub="글만 들어가요. 사진은 빠져요" onClick={() => void doExport()} />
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
                catch (err) { toast(why(err)); }
                e.target.value = "";
              }}
            />
            {usage?.left != null && (
              <details className="set-admin">
                <summary>관리자 메뉴<Chevron /></summary>
                {usage.all != null && <div className="set-row"><span className="set-l">전체 팀 사진</span><span className="set-v">{fmtBytes(usage.all)} / 10GB</span></div>}
                {bak && <Row label="밤마다 글 백업" value={bak.ok_at ? `${fmtRange(new Date(bak.ok_at).toLocaleDateString("sv"), null)} · ${fmtBytes(bak.bytes)}` : "아직 없음"} sub={bak.error ? "마지막 백업이 안 됐어요" : undefined} onClick={() => go({ pop: "set-backup" })} />}
                {usage.supa != null && <div className="set-row"><span className="set-l">옛 저장소에 남은 파일</span><span className="set-v">{fmtBytes(usage.supa)}</span></div>}
                {usage.left > 0 && <Row label="옛 사진 옮기기" value={`${usage.left}장`} onClick={() => void migrate()} disabled={mig?.endsWith("…")} />}
                <Row label="사진 빠짐없는지 확인" sub={mig ?? undefined} onClick={() => void verify()} disabled={mig?.endsWith("…")} />
              </details>
            )}
          </Pane>
        )}

        {pop === "set-backup" && (
          <Pane title="글 백업">
            <p className="muted set-note">날마다 새벽에 모든 팀의 글을 복사하고 30일 동안 보관해요. 날짜를 누르면 {label}에서 없어진 기록만 되살려요.</p>
            {typeof days === "string" ? <p className="muted set-note">{days}</p> : days.map((d) => <Row key={d.day} label={fmtRange(d.day, null)} value={fmtBytes(d.bytes)} onClick={() => void bring(d.day)} />)}
          </Pane>
        )}

        {pop === "set-trash" && (
          <Pane title="지운 기록">
            {trash.length === 0 && <p className="muted set-note">지운 기록이 없어요.</p>}
            {trash.map((t) => (
              <div className="set-row" key={t.id}>
                <span className="set-l">{t.title || "제목 없는 기록"}<small>{t.startDate && `${fmtRange(t.startDate, t.endDate)} · `}{Math.ceil((t.deletedAt! + KEEP_MS - Date.now()) / 864e5)}일 남음</small></span>
                <button className="set-act" aria-label={`${t.title} 되살리기`} onClick={() => void restoreTrip(t.id).then(() => toast("되살렸어요"))}>되살리기</button>
              </div>
            ))}
          </Pane>
        )}

        {pop === "set-account" && session && (
          <Pane title="계정">
            <div className="set-row"><span className="set-l">이메일</span><span className="set-v">{session.user.email}</span></div>
            {KAKAO_LOGIN && (session.user.identities?.some((i) => i.provider === "kakao")
              ? <div className="set-row"><span className="set-l">카카오</span><span className="set-v">연결됨</span></div>
              : <Row label="카카오 연결" sub="다음부터 카카오로 들어올 수 있어요" onClick={() => void goKakao(true).catch((x) => toast(why(x)))} />)}
            <Row label="로그아웃" onClick={() => void logout()} />
            <hr />
            <Row label="내 계정 지우기" sub={many ? "모든 팀에서 나가요. 나 혼자인 팀은 기록도 지워져요" : names.length === 1 ? "팀에 나 혼자라 기록과 사진도 지워져요" : "로그인만 사라지고 팀 기록은 남아요"} danger onClick={() => void remove("delete_me")} />
          </Pane>
        )}

        {pop === "set-share" && (
          <Pane title="다른 집에 앱 소개하기">
            <p className="muted set-note">그 집만의 지도가 새로 생겨요. 서로 기록은 안 보여요.</p>
            {invite ? (
              <div className="set-form">
                <input className="input" readOnly value={invite} onFocus={(e) => e.target.select()} aria-label="초대 링크" />
                <button className="btn btn-primary" onClick={() => void share(invite)}>보내기</button>
                <p className="muted set-note">7일 동안 한 집만 쓸 수 있어요. 다른 집에는 새 링크를 보내 주세요.</p>
              </div>
            ) : <div className="set-form"><button className="btn btn-primary" onClick={() => void newInvite()}>링크 만들기</button></div>}
          </Pane>
        )}

        {pop === "help" && <Pane title="고객센터"><DeskLinks className="set-row" /></Pane>}

        {pop === "set-about" && (
          <Pane title="앱 정보">
            <div className="about">
              <Seal size={52} />
              <p className="serif about-name">한땅한땅</p>
              <p className="muted">버전 {VERSION}</p>
              <p className="muted">행정동 경계 {geoVersion.replace(/(\d{4})(\d{2})(\d{2})/, "$1.$2.$3")} 기준 (vuski/admdongkor)<br />국가 경계 Natural Earth, 대만 내무부<br />해외 식당 Overture Maps · Foursquare, 명소 위치 © OpenStreetMap</p>
            </div>
          </Pane>
        )}
      </div>
    </main>
  );
}

const NAV = { naver: "네이버 지도", kakao: "카카오내비" }, THEME = { system: "자동", light: "밝게", dark: "어둡게" };
const COLOR = { mint: "민트", pink: "벚꽃", lavender: "라벤더", forest: "숲", cocoa: "코코아" };

const FAMILY_LIMIT = 1024 * 1024 * 1024; // 서버가 팀 한도를 알려 주지 않을 때

async function share(url: string) {
  const text = "한땅한땅에 초대해요. 링크를 열고 이메일로 로그인해 주세요.";
  if (navigator.share) { await navigator.share({ title: "한땅한땅 팀 초대", text, url }).catch(() => {}); return; }
  await navigator.clipboard?.writeText(url).catch(() => {});
  toast("링크를 복사했어요. 카톡에 붙여 넣으세요.");
}

function savedLabel(phase: string, pending: number, last: number | null): string {
  if (phase === "error") return "저장하지 못했어요";
  if (phase === "offline") return pending ? `${pending}개 기다리는 중` : "인터넷 없음";
  if (pending) return `${pending}개 올리는 중`;
  return last ? "모두 저장됨" : "확인하는 중";
}
function savedSub(phase: string, last: number | null) {
  if (phase === "offline") return "인터넷에 연결되면 저절로 저장돼요";
  return last ? `${ago(last)} 맞췄어요` : undefined;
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
