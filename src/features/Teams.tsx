// 여러 팀 중 어느 지도를 볼지: 지도 위 이름표, 고르는 창, 기록할 때 확인. 팀이 하나면 이름표와 확인은 안 보임
import { why } from "../lib/diag";
import { useEffect, useState } from "react";
import { toast } from "../lib/Dialog";
import { go, useRoute } from "../lib/router";
import { famNow } from "../data/scope";
import { familyNames, loadTeams, newTeam, switchTeam, teamLabel, unsentIn, useMe, useTeams, type Team } from "../sync/sync";
import { Check, Chevron } from "../ui/bits";
import { Pane } from "../ui/Pane";
import { TeamFace } from "./TeamPic";
import "./extras.css";

const labelOf = (t: Team) => teamLabel(t.team, t.by);
const POSE = ["pair", "boxed", "hike", "crash", "tumble"];

/** plain: 지도 위 카드 안에서는 바탕 없이 이름만 */
export function TeamPill({ plain }: { plain?: boolean }) {
  const teams = useTeams((s) => s.teams), now = teams.find((t) => t.id === famNow());
  if (teams.length < 2) return null;
  const news = teams.reduce((n, t) => n + (t === now ? 0 : t.news), 0);
  return (
    <button className={plain ? "team-name" : "team-pill"} onClick={() => go({ pop: "teams" })} aria-label={`${now ? labelOf(now) : "팀"} 보는 중. 팀 바꾸기${news ? `, 다른 팀에 새 기록 ${news}개` : ""}`}>
      <span>{now ? labelOf(now) : "팀 고르기"}</span><Chevron />{news > 0 && <i aria-hidden />}
    </button>
  );
}

/** 지도 위에서는 볼 팀을, 새 기록을 쓰는 중에는 남길 팀을 고름. 쓰던 내용은 들고 감 */
export function TeamPick({ onClose }: { onClose: () => void }) {
  const write = useRoute().edit === "new";
  return <Pane title={write ? "어느 팀에 남길까요?" : "어느 팀 지도를 볼까요?"} label="팀 고르기" className="team-sheet" onClose={onClose}><TeamList onSame={onClose} write={write} /></Pane>;
}

/** 내 팀들(둘 이상일 때)과 새 팀 만들기. 지도 위 창에서는 누르면 그 팀으로 옮기고, 설정의 팀 관리(onPick)에서는 고르기만 함 */
export function TeamList({ onSame, write = false, picked, onPick }: { onSame?: () => void; write?: boolean; picked?: string; onPick?: (id: string) => void }) {
  const teams = useTeams((s) => s.teams), me = useMe((s) => s.me);
  const [left, setLeft] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false), [name, setName] = useState<string | null>(null);
  useEffect(() => { void loadTeams().catch(() => {}); }, []);
  useEffect(() => {
    void Promise.all(teams.map(async (t) => [t.id, await unsentIn(t.id)] as const)).then((x) => setLeft(Object.fromEntries(x))).catch(() => {});
  }, [teams]);
  const pick = async (t: Team) => {
    if (onPick) return onPick(t.id);
    if (t.id === famNow()) return onSame?.();
    setBusy(true);
    await switchTeam(t.id, write).catch((x) => { setBusy(false); toast(why(x)); });
  };
  const make = async () => {
    setBusy(true);
    try { await newTeam(name!); } catch (x) { setBusy(false); toast(why(x)); }
  };
  return (
    <div className="team-list">
      {teams.length > 1 && teams.map((t, i) => {
        const on = t.id === famNow(), lit = onPick ? t.id === picked : on;
        return (
          <button key={t.id} className={`team-row${lit ? " on" : ""}`} aria-current={on || undefined} aria-pressed={onPick && lit} disabled={busy} onClick={() => void pick(t)}>
            <TeamFace pic={t.pic} fallback={`pose/${POSE[i % POSE.length]}`} size={56} />
            <span><b>{labelOf(t)}</b><small>{t.members}명 · 기록 {t.trips}개{left[t.id] ? ` · 안 올라간 것 ${left[t.id]}개` : ""}</small></span>
            {write ? on && <em className="see"><Check size={22} /></em> : on ? <em>보는 중</em> : t.news > 0 ? <em className="news">새 기록 {t.news}</em> : !onPick && <em className="see">지도 보기</em>}
          </button>
        );
      })}
      {!write && (me?.admin || me?.open_signup) && teams.length < 5 && (name === null
        ? <button className="team-new" disabled={busy} onClick={() => setName("")}>+ 새 팀 만들기</button>
        : (
          <form className="team-form" onSubmit={(e) => { e.preventDefault(); void make(); }}>
            <input className="input" autoFocus value={name} maxLength={12} onChange={(e) => setName(e.target.value)} placeholder="예: 본가" aria-label="새 팀 이름" />
            <button className="btn btn-primary" disabled={busy || !name.trim()}>만들기</button>
          </form>
        ))}
      <p className="team-foot muted">{busy ? "팀 지도를 여는 중…" : "기록은 팀마다 따로 모여요"}</p>
    </div>
  );
}

/** 팀 관리에서 고른, 지금 안 보는 팀: 팀원과 그 팀 지도로 가는 단추 */
export function OtherTeam({ team, mine }: { team: Team; mine?: string }) {
  const [who, setWho] = useState<Awaited<ReturnType<typeof familyNames>> | string>("불러오는 중…"), [busy, setBusy] = useState(false);
  useEffect(() => {
    let off = false;
    familyNames(team.id).then((n) => { if (!off) setWho(n); }, (x) => { if (!off) setWho(why(x)); });
    return () => { off = true; };
  }, [team.id]);
  return (
    <>
      <h3>팀원 {team.members}명</h3>
      {typeof who === "string" ? <div className="set-row"><span className="muted">{who}</span></div> : <People list={who} mine={mine} />}
      <button className="btn btn-primary team-go" disabled={busy} onClick={() => { setBusy(true); void switchTeam(team.id).catch((x) => { setBusy(false); toast(why(x)); }); }}>{busy ? "팀 지도를 여는 중…" : "이 팀 지도 보기"}</button>
    </>
  );
}

/** 팀원 한 줄씩. onKick 이 있으면 팀장 아닌 사람 옆에 내보내기 */
export function People({ list, mine, onKick }: { list: { id: string; name: string; owner: boolean }[]; mine?: string; onKick?: (n: { id: string; name: string }) => void }) {
  return list.map((n) => (
    <div className="set-row team-man" key={n.id}>
      <span className="set-l">{n.name}{n.id === mine && <em>나</em>}</span>
      {n.owner ? <span className="set-v">팀장</span> : onKick && <button className="set-act" onClick={() => onKick(n)}>내보내기</button>}
    </div>
  ));
}

/** 새 기록: 어느 팀에 남길지. 팀이 몇이든 한 줄 */
export function TeamField() {
  const teams = useTeams((s) => s.teams), i = teams.findIndex((t) => t.id === famNow()), t = teams[i];
  if (teams.length < 2 || !t) return null;
  return (
    <div className="field">
      <span>어느 팀에 남길까요?</span>
      <button type="button" className="team-one" aria-label={`${labelOf(t)} ${t.members}명에게 보여요. 팀 바꾸기`} onClick={() => go({ pop: "teams" })}>
        <TeamFace pic={t.pic} fallback={`pose/${POSE[i % POSE.length]}`} size={40} />
        <b>{labelOf(t)}</b><small>{t.members}명</small><em>바꾸기</em>
      </button>
    </div>
  );
}
