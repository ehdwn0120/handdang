// 여권: 해외여행마다 간 나라에 랜드마크 도장 하나. 도장을 누르면 그때 기록
import { useMemo } from "react";
import type { TripFull } from "../data/repo";
import { passOf } from "../lib/stats";
import { go, useRoute } from "../lib/router";
import { fmtRange } from "../lib/store";
import { PageBar } from "../ui/bits";
import { Pane } from "../ui/Pane";
import PassStamp from "../ui/PassStamp";
import { landmark } from "../ui/landmarks";
import TripCard from "./trips/TripCard";
import "./passport.css";

const more = (xs: string[]) => (xs.length > 1 ? `${xs[0]} 외 ${xs.length - 1}` : xs[0] ?? "");

/** 기록 화면 위의 여권 표지. 해외 기록이 없으면 안 보임 */
export function PassCover({ trips }: { trips: TripFull[] }) {
  const ps = useMemo(() => passOf(trips), [trips]);
  if (!ps.length) return null;
  return (
    <button className="pass-cover" onClick={() => go({ recap: "pass", pop: null })}>
      <span className="pass-seal"><img src="./art/nyangf.webp" alt="" /></span>
      <span><b>우리 팀 여권</b><small>나라 {new Set(ps.map((p) => p.code)).size}곳 · 도장 {ps.length}개</small></span>
      <i aria-hidden="true">›</i>
    </button>
  );
}

export default function Passport({ trips }: { trips: TripFull[] }) {
  const ps = useMemo(() => passOf(trips), [trips]), pop = useRoute().pop;
  const on = ps.find((p) => pop === `stamp:${p.key}`), years = [...new Set(ps.map((p) => p.from?.slice(0, 4) ?? ""))];
  return (
    <main className="page pass-page" aria-label="우리 팀 여권">
      <div className="page-inner">
        <PageBar title="우리 팀 여권" />
        {!ps.length && <div className="card empty"><p>해외여행을 기록하면 나라마다 도장이 찍혀요.</p></div>}
        {years.map((y) => (
          <section key={y} className="pass-sheet">
            <h2>{y || "날짜 없음"}<small>도장 {ps.filter((p) => (p.from?.slice(0, 4) ?? "") === y).length}개</small></h2>
            <div>
              {ps.filter((p) => (p.from?.slice(0, 4) ?? "") === y).map((p) => (
                <button key={p.key} aria-label={`${p.name} 도장, ${p.from ? fmtRange(p.from, p.to) : "날짜 없음"}`} onClick={() => go({ pop: `stamp:${p.key}` })}>
                  <PassStamp code={p.code} name={p.name} city={more(p.subs)} date={p.from?.replaceAll("-", ".") ?? "다녀옴"} seed={p.no} />
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
      {on && (
        <Pane title={on.name}>
          <p className="muted set-note">{[landmark(on.code)?.[0], on.subs.join(", "), on.from && fmtRange(on.from, on.to)].filter(Boolean).join(" · ")}</p>
          {on.trips.map((t, i) => <TripCard key={t.id} trip={t} i={i} />)}
        </Pane>
      )}
    </main>
  );
}
