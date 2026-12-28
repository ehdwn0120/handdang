// 지도 위 게임판: 우리 땅 게이지(위) + 다음 퀘스트(아래)
import { useMemo, type ReactNode } from "react";
import type { TripFull, Visit } from "../data/repo";
import { childrenOf, getRegion, pathOf } from "../geo/regions";
import { abroadOf, firstVisits, landPct, totalSgg } from "../lib/stats";
import { go } from "../lib/router";
import { daysLeft, monthQuest, posesFor, quests, titleNow, titles, useAdj, weekLeft, weekQuest } from "../lib/play";
import { today, usePrefs } from "../lib/store";
import "./game.css";

export function LandGauge({ trips }: { trips: TripFull[] }) {
  const got = useMemo(() => firstVisits(trips).size, [trips]);
  const pct = landPct(got);
  const picked = usePrefs((s) => s.title), adj = useAdj();
  const title = useMemo(() => { const q = quests(trips); return titleNow(titles(q.best, q.done), picked); }, [trips, picked, adj]);
  return (
    <button className="hud card" onClick={() => go({ tab: "land" })} aria-label={`대한민국 ${pct}퍼센트, ${totalSgg()}곳 중 ${got}곳${title ? `, 칭호 ${title.name}` : ""}. 자세히 보기`}>
      <span className="hud-flag kr" style={{ backgroundImage: "url(flags/KR.png)" }} />
      <span className="hud-main">
        <span className="hud-row"><b>대한민국</b>{title && <em className="hud-title">{title.name}</em>}</span>
        <span className="hud-row"><span className="gauge"><i style={{ width: `max(${got ? 14 : 0}px, ${pct}%)` }} /></span><small>{got} / {totalSgg()}곳</small></span>
      </span>
    </button>
  );
}

/** 해외·세계를 볼 때: 그 나라 이름과 다녀온 곳 */
export function AbroadGauge({ region, visits }: { region: string | null; visits: Map<string, Visit> }) {
  const code = region && pathOf(region)[0];
  const subs = useMemo(() => (code ? childrenOf(code) : []), [code]);
  const n = code ? visits.get(code)?.visits ?? 0 : abroadOf(visits).length;
  const got = subs.filter((r) => visits.has(r.code)).length;
  const bar = got > 0 && subs.length > 1;
  return (
    <div className="hud card">
      {code ? <span className="hud-flag" style={{ backgroundImage: `url(flags/${code}.png)` }} /> : <img src="./art/nyangf.webp" alt="" width={48} height={48} />}
      <span className="hud-main">
        <span className="hud-row"><b>{code ? getRegion(code)?.name : "세계"}</b></span>
        {bar ? <span className="hud-row"><span className="gauge"><i style={{ width: `max(14px, ${(got / subs.length) * 100}%)` }} /></span><small>{got} / {subs.length}곳</small></span>
          : <small>{n ? (code ? `${n}번 다녀왔어요` : `해외 ${n}개 나라 다녀왔어요`) : "아직 안 가 봤어요"}</small>}
      </span>
    </div>
  );
}

/** 다녀온 나라 국기와 횟수. 누르면 그 나라 지도로 */
export const Flags = ({ list }: { list: { code: string; n: number }[] }) => list.map(({ code, n }) => {
  const name = getRegion(code)?.name;
  return (
    <button key={code} className="flag-btn" onClick={() => go({ tab: "map", region: code })} aria-label={`${name} ${n}번. 지도 보기`}>
      <i style={{ backgroundImage: `url(flags/${code}.png)` }}><b>{n}</b></i>{name}
    </button>
  );
});

/** 조금만 더 하면 되는 퀘스트 하나. 누르면 전부 보기 */
export function Goal({ trips }: { trips: TripFull[] }) {
  const adj = useAdj();
  // 이번 주, 이달 퀘스트를 깰 때까지는 그것부터
  const q = useMemo(() => { const w = weekQuest(trips), m = monthQuest(trips, today().slice(0, 7)); return w.got < w.need ? w : m.got < m.need ? m : quests(trips).open[0]; }, [trips, adj]);
  const month = q && "month" in q ? q.month : 0;
  const left = q ? q.need - q.got : 0;
  return (
    <button className="goal card" onClick={() => go({ tab: "land" })}>
      <img src={q ? posesFor([q])[0] : "./art/pose/c-sleep.webp"} alt="" width={54} height={54} />
      <span>
        <b>{q?.title ?? "퀘스트를 다 깼어!"}</b>
        <small>{q ? "kind" in q ? `${q.got}/${q.need} · ${weekLeft()} · 이번 주 퀘스트` : month ? `${q.got}/${q.need} · ${daysLeft()} · ${month}월 퀘스트` : `${left}${q.unit}만 더! 퀘스트 보기` : "이제 뭐 하고 놀지?"}</small>
      </span>
    </button>
  );
}

/** 고양이 한마디. 한 화면에 한 마리만 */
export function CatSay({ who, children }: { who: "nyang" | "nabi"; children: ReactNode }) {
  return <div className="cat-say"><img src={`./art/${who}f.webp`} alt="" width={56} height={56} /><p>{children}</p></div>;
}
