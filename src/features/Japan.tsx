// 우리 땅 → 일본: 현 47곳, 일본 퀘스트, 지방별 정복, 예전에 다녀온 곳
import { useMemo, useState } from "react";
import { oldTrip, paintOld, type TripFull } from "../data/repo";
import { getRegion } from "../geo/regions";
import { ZONES } from "../geo/japan";
import { isJapan, posesFor, prefsOf, quests } from "../lib/play";
import { back, go, useRoute } from "../lib/router";
import { usePrefs, useStamps } from "../lib/store";
import { toast } from "../lib/Dialog";
import { useMe } from "../sync/sync";
import { Pane, Row, Seg } from "../ui/Pane";
import { Check, PlaceName } from "../ui/bits";
import { Bar } from "./Conquest";
import { drawLand } from "./brag";
import { useShare } from "./Share";

export const LandSeg = ({ now }: { now: "KR" | "JP" }) => (
  <div className="land-seg"><Seg value={now} onPick={(v) => go({ region: v }, { replace: true })} items={[["KR", "대한민국"], ["JP", "일본"]]} /></div>
);

export default function Japan({ trips }: { trips: TripFull[] }) {
  const got = useMemo(() => prefsOf(trips), [trips]), pop = useRoute().pop;
  const q = useMemo(() => { const all = quests(trips); return { open: all.open.filter(isJapan).slice(0, 4), done: all.best.filter(isJapan).length }; }, [trips]);
  const team = useMe((s) => s.me?.team) || "우리 팀", share = useShare();
  const times = trips.filter((t) => t.status === "confirmed" && t.places.some((p) => p.regionPath[0] === "JP")).length;
  const rows = ZONES.map((z) => ({ ...z, got: z.prefs.filter((c) => got.has(c)).length })), poses = posesFor(q.open);
  return (
    <main className="page under-tabs" aria-label="우리 땅">
      <div className="page-inner">
        <div className="page-bar"><h1 className="page-title" style={{ paddingLeft: 8 }}>우리 땅</h1></div>
        <LandSeg now="JP" />
        <section className="card conq-hero">
          <p className="muted">일본 현 47곳 중 {got.size}곳</p>
          <p className="conq-big"><b>{((got.size / 47) * 100).toFixed(1)}</b>%</p>
          <Bar got={got.size} total={47} />
          <p className="muted conq-sub">여행 {times}번 · 지방 {rows.filter((r) => r.got).length}곳</p>
          {got.size > 0 && <button className="btn conq-brag" disabled={share.busy} onClick={() => void share.make(() => drawLand(trips, team, true), "handdang-일본", "일본 땅 지도 이미지")}>{share.busy ? "만드는 중…" : "일본 땅 자랑하기"}</button>}
        </section>
        {q.open.length > 0 && (
          <section className="card play-card">
            <h2>일본 퀘스트</h2>
            {q.open.map((x, i) => (
              <div key={x.id} className="quest">
                <img src={poses[i]} alt="" width={52} height={52} />
                <b>{x.title}</b><small>{x.got}/{x.need}</small>
                <Bar got={x.got} total={x.need} />
              </div>
            ))}
          </section>
        )}
        <section className="card set-card">
          <Row label="예전에 다녀온 곳" value="한꺼번에 칠하기" onClick={() => go({ pop: "old-jp" })} />
          <Row label="일본에서 받은 도장" value={`${q.done}개`} />
        </section>
        <section className="card play-card">
          <h2>지방별 정복</h2>
          {rows.map((r) => (
            <button key={r.code} className="conq-row" onClick={() => go({ tab: "map", region: r.code })}>
              <span>{r.name}</span><Bar got={r.got} total={r.prefs.length} /><small>{r.got}/{r.prefs.length}</small>
            </button>
          ))}
        </section>
        {pop === "old-jp" && <OldJapan trips={trips} />}
        {share.sheet}
      </div>
    </main>
  );
}

/** 현 이름을 톡톡 눌러 한꺼번에 칠하기. 한국의 '예전에 다녀온 곳'과 같은 기록에 모음 */
function OldJapan({ trips }: { trips: TripFull[] }) {
  const old = useMemo(() => oldTrip(trips), [trips]);
  const saved = useMemo(() => (old?.places ?? []).filter((p) => !p.poi).map((p) => p.regionCode), [old]);
  const locked = useMemo(() => prefsOf(trips.filter((t) => t !== old)), [trips, old]); // 다른 기록으로 이미 칠한 땅
  const [on, setOn] = useState(saved), [busy, setBusy] = useState(false);
  const add = on.filter((c) => !saved.includes(c)), dirty = add.length > 0 || saved.some((c) => !on.includes(c));
  const save = async () => {
    setBusy(true);
    await paintOld(old, on, usePrefs.getState().author);
    back();
    if (add.length) useStamps.getState().push(add); else toast("고쳤어요");
  };
  return (
    <Pane title="다녀온 곳을 모두 눌러 주세요" label="예전에 다녀온 일본">
      {ZONES.map((z) => (
        <section key={z.code} className="old-jp">
          <h3>{z.name}</h3>
          <div className="gu-pick">
            {z.prefs.map((c) => { const lock = locked.has(c), yes = lock || on.includes(c); return <button key={c} aria-pressed={yes} disabled={lock} aria-label={getRegion(c)?.name} onClick={() => setOn(yes ? on.filter((x) => x !== c) : [...on, c])}>{yes && <Check size={14} />}<PlaceName code={c} /></button>; })}
          </div>
        </section>
      ))}
      <button className="btn btn-primary old-jp-go" disabled={!dirty || busy} onClick={() => void save()}>{add.length ? `${add.length}곳 한꺼번에 칠하기` : dirty ? "고친 대로 저장하기" : "다녀온 곳을 골라 주세요"}</button>
    </Pane>
  );
}
