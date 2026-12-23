// 지도 위 게임판: 우리 땅 게이지(위) + 나비가 알려 주는 다음 목표(아래)
import { useMemo, type ReactNode } from "react";
import type { TripFull } from "../data/repo";
import { firstVisits, landPct, nextGoal, totalSgg } from "../lib/stats";
import { go } from "../lib/router";
import { subJosa } from "../lib/josa";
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

export function Goal({ trips }: { trips: TripFull[] }) {
  const goal = useMemo(() => nextGoal(trips), [trips]);
  return (
    <button className="goal card" onClick={() => (goal ? go({ region: goal.code }) : go({ edit: "new" }))}>
      <img src="./art/nabif.webp" alt="" width={46} height={46} />
      <span>
        <b>{goal ? `${goal.name} 완전 정복까지 ${goal.left}곳!` : "다음 땅은 어디로 할까?"}</b>
        <small>{goal ? (goal.left === 1 ? "하나 남았는데… 안 갈 거야?" : `${goal.name}${subJosa(goal.name)} 제일 가까워. 가 볼래?`) : "깃발은 준비됐어."}</small>
      </span>
    </button>
  );
}

/** 고양이 한마디. 한 화면에 한 마리만 */
export function CatSay({ who, children }: { who: "nyang" | "nabi"; children: ReactNode }) {
  return <div className="cat-say"><img src={`./art/${who}f.webp`} alt="" width={56} height={56} /><p>{children}</p></div>;
}
