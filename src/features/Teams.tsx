// 여러 팀 중 어느 지도를 볼지: 지도 위 이름표, 고르는 창, 기록할 때 확인. 팀이 하나면 이름표와 확인은 안 보임
import { useEffect, useState } from "react";
import { toast } from "../lib/Dialog";
import { go } from "../lib/router";
import { famNow } from "../data/scope";
import { loadTeams, newTeam, switchTeam, teamLabel, unsentIn, useMe, useTeams, type Team } from "../sync/sync";
import { Chevron, X } from "../ui/bits";
import "./extras.css";

const labelOf = (t: Team) => teamLabel(t.team, t.by);
const POSE = ["pair", "party", "jump", "flat", "lost"];

export function TeamPill() {
  const teams = useTeams((s) => s.teams), now = teams.find((t) => t.id === famNow());
  if (teams.length < 2) return null;
  const news = teams.reduce((n, t) => n + (t === now ? 0 : t.news), 0);
  return (
    <button className="team-pill" onClick={() => go({ pop: "teams" })} aria-label={`${now ? labelOf(now) : "팀"} 보는 중. 팀 바꾸기${news ? `, 다른 팀에 새 기록 ${news}개` : ""}`}>
      <span>{now ? labelOf(now) : "팀 고르기"}</span><Chevron />{news > 0 && <i aria-hidden />}
    </button>
  );
}

export function TeamPick({ onClose }: { onClose: () => void }) {
  const teams = useTeams((s) => s.teams), me = useMe((s) => s.me);
  const [left, setLeft] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false), [name, setName] = useState<string | null>(null);
  useEffect(() => { void loadTeams().catch(() => {}); }, []);
  useEffect(() => {
    void Promise.all(teams.map(async (t) => [t.id, await unsentIn(t.id)] as const)).then((x) => setLeft(Object.fromEntries(x))).catch(() => {});
  }, [teams]);
  const pick = async (t: Team) => {
    if (t.id === famNow()) return onClose();
    setBusy(true);
    history.replaceState(history.state, "", "#/r/KR"); // 새로 열면 그 팀의 첫 지도부터
    await switchTeam(t.id).catch((x) => { setBusy(false); toast((x as Error).message); });
  };
  const make = async () => {
    setBusy(true);
    history.replaceState(history.state, "", "#/r/KR");
    try { await newTeam(name!); } catch (x) { setBusy(false); toast((x as Error).message); }
  };
  return (
    <div className="gate-back team-back" onClick={onClose}>
      <div className="gate-sheet card team-sheet" role="dialog" aria-label="팀 고르기" onClick={(e) => e.stopPropagation()}>
        <button className="icon-btn team-x" onClick={onClose} aria-label="닫기"><X /></button>
        <h2>{teams.length > 1 ? "어느 팀 지도를 볼까요?" : "팀 하나 더 만들기"}</h2>
        {teams.map((t, i) => {
          const on = t.id === famNow();
          return (
            <button key={t.id} className={`team-row${on ? " on" : ""}`} aria-current={on || undefined} disabled={busy} onClick={() => void pick(t)}>
              <img src={`./art/pose/${POSE[i % POSE.length]}.webp`} alt="" width={56} height={56} />
              <span><b>{labelOf(t)}</b><small>{t.members}명 · 기록 {t.trips}개{left[t.id] ? ` · 안 올라간 것 ${left[t.id]}개` : ""}</small></span>
              {on ? <em>보는 중</em> : t.news > 0 && <em className="news">새 기록 {t.news}</em>}
            </button>
          );
        })}
        {(me?.admin || me?.open_signup) && teams.length < 5 && (name === null
          ? <button className="btn team-new" disabled={busy} onClick={() => setName("")}>+ 새 팀 만들기</button>
          : (
            <form className="team-form" onSubmit={(e) => { e.preventDefault(); void make(); }}>
              <input className="input" autoFocus value={name} maxLength={12} onChange={(e) => setName(e.target.value)} placeholder="예: 본가" aria-label="새 팀 이름" />
              <button className="btn btn-primary" disabled={busy || !name.trim()}>만들기</button>
            </form>
          ))}
        <p className="team-foot muted">{busy ? "팀 지도를 여는 중…" : "팀끼리는 서로 기록을 볼 수 없어요"}</p>
      </div>
    </div>
  );
}

/** 새 기록: 어느 팀에 남길지. 다른 팀을 고르면 쓰던 내용을 들고 그 팀으로 감 */
export function TeamField() {
  const teams = useTeams((s) => s.teams), [busy, setBusy] = useState(false);
  if (teams.length < 2) return null;
  return (
    <div className="field" role="group" aria-label="어느 팀에 남길까요?">
      <span>어느 팀에 남길까요?</span>
      <div className="team-seg">
        {teams.map((t) => (
          <button key={t.id} type="button" aria-pressed={t.id === famNow()} disabled={busy} onClick={() => {
            if (t.id === famNow()) return;
            setBusy(true);
            void switchTeam(t.id, true).catch((x) => { setBusy(false); toast((x as Error).message); });
          }}>{labelOf(t)}</button>
        ))}
      </div>
    </div>
  );
}
export function TeamNote() {
  const teams = useTeams((s) => s.teams), t = teams.find((x) => x.id === famNow());
  return teams.length > 1 && t ? <p className="team-note"><b>{labelOf(t)}</b> {t.members}명에게 보여요</p> : null;
}
