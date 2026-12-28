// 설정 → 새 기록 알림
import { useState } from "react";
import { toast } from "../lib/Dialog";
import { why } from "../lib/diag";
import { isApp } from "../lib/native";
import { blocked, pushOff, pushOn, pushTeam, usePush } from "../sync/push";
import { teamLabel, useTeams } from "../sync/sync";
import { Pane, Seg } from "../ui/Pane";

const BLOCKED = "폰 설정에서 한땅한땅 알림을 허용해 주세요";
/** 켜기: 폰의 허락 창이 뜨게 누른 자리에서 바로 부름 */
export const turnOn = () => pushOn().then((ok) => { if (!ok) toast(blocked() ? BLOCKED : "알림을 켜지 않았어요"); }).catch((x) => toast(why(x)));

const ONOFF: ["on" | "off", string][] = [["on", "켜기"], ["off", "끄기"]];
export function PushPane() {
  const { on, off } = usePush(), teams = useTeams((s) => s.teams);
  const [busy, setBusy] = useState(false);
  const run = (p: Promise<unknown>) => { setBusy(true); void p.catch((x) => toast(why(x))).finally(() => setBusy(false)); };
  return (
    <Pane title="새 기록 알림">
      <p className="muted set-note">팀원이 새 여행을 남기면 알려 줘요.<br />알림에는 이름과 지역만 보여요.</p>
      <div className="set-row set-seg" aria-busy={busy}><Seg value={on ? "on" : "off"} onPick={(v) => !busy && (v === "on") !== on && run(v === "on" ? turnOn() : pushOff())} items={ONOFF} /></div>
      {on && teams.length > 1 && teams.map((t) => (
        <div key={t.id} className="set-row push-team" role="group" aria-label={teamLabel(t.team, t.by)}>
          <span className="set-l">{teamLabel(t.team, t.by)}</span>
          <Seg value={off.includes(t.id) ? "off" : "on"} onPick={(v) => !busy && run(pushTeam(t.id, v === "on"))} items={ONOFF} />
        </div>
      ))}
      {!on && !isApp && blocked() && <p className="muted set-note">지금은 막혀 있어요. {BLOCKED}.</p>}
    </Pane>
  );
}
