// 지도 위 게임판: 우리 땅 게이지(위) + 다음 퀘스트(아래)
import { useMemo, type ReactNode } from "react";
import type { TripFull } from "../data/repo";
import { firstVisits, landPct, totalSgg } from "../lib/stats";
import { go } from "../lib/router";
import { quests, useAdj } from "../lib/play";
import "./game.css";

export function LandGauge({ trips }: { trips: TripFull[] }) {
  const got = useMemo(() => firstVisits(trips).size, [trips]);
  const pct = landPct(got);
  return (
    <button className="hud card" onClick={() => go({ conq: true })} aria-label={`우리 땅 ${pct}퍼센트, ${totalSgg()}곳 중 ${got}곳. 자세히 보기`}>
      <img src="./art/nyangf.webp" alt="" width={52} height={52} />
      <span className="hud-main">
        <span className="hud-row"><b>우리 땅 {pct}%</b><small>{got} / {totalSgg()}곳</small></span>
        <span className="gauge"><i style={{ width: `max(${got ? 14 : 0}px, ${pct}%)` }} /></span>
      </span>
    </button>
  );
}

/** 조금만 더 하면 되는 퀘스트 하나. 누르면 전부 보기 */
export function Goal({ trips }: { trips: TripFull[] }) {
  const adj = useAdj();
  const q = useMemo(() => quests(trips).open[0], [trips, adj]);
  const left = q ? q.need - q.got : 0;
  return (
    <button className="goal card" onClick={() => go({ conq: true })}>
      <img src="./art/nabif.webp" alt="" width={46} height={46} />
      <span>
        <b>{q?.title ?? "퀘스트를 다 깼어!"}</b>
        <small>{q ? `${left}${q.id.startsWith("again") ? "번" : q.id.startsWith("season") ? "계절" : "곳"}만 더! 퀘스트 보기` : "이제 뭐 하고 놀지?"}</small>
      </span>
    </button>
  );
}

/** 고양이 한마디. 한 화면에 한 마리만 */
export function CatSay({ who, children }: { who: "nyang" | "nabi"; children: ReactNode }) {
  return <div className="cat-say"><img src={`./art/${who}f.webp`} alt="" width={56} height={56} /><p>{children}</p></div>;
}
