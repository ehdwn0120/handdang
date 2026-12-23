// 정복 현황: 전국 시군구 N곳 중 M곳 + 시도별 막대
import { useMemo } from "react";
import type { TripFull } from "../data/repo";
import { childrenOf, shortSido } from "../geo/regions";
import { allSgg, firstVisits, landPct, totalSgg } from "../lib/stats";
import { back, go } from "../lib/router";
import { Back } from "../ui/bits";
import "./extras.css";

export default function Conquest({ trips, stats }: { trips: TripFull[]; stats: { countries: number; sido: number; trips: number } }) {
  const { got, rows } = useMemo(() => {
    const fv = firstVisits(trips);
    const sets = allSgg();
    const rows = childrenOf("KR").map((s) => {
      const set = sets.get(s.code) ?? new Set<string>();
      return { code: s.code, name: s.name, total: set.size, got: [...set].filter((k) => fv.has(k)).length };
    }).sort((a, b) => b.got / (b.total || 1) - a.got / (a.total || 1) || b.got - a.got);
    return { got: fv.size, rows };
  }, [trips]);
  const total = totalSgg();
  return (
    <main className="page paper recap-page" aria-label="정복 현황">
      <div className="page-inner">
        <div className="page-bar">
          <button className="icon-btn" onClick={back} aria-label="뒤로"><Back /></button>
          <b>우리 땅</b>
          <span style={{ width: 44 }} />
        </div>
        <section className="card conq-hero">
          <p className="muted">전국 시군구 {total}곳 중 {got}곳</p>
          <p className="conq-big"><b>{landPct(got)}</b>%</p>
          <Bar got={got} total={total} />
          <p className="muted conq-sub">여행 {stats.trips}번 · 시·도 {stats.sido}곳 · 나라 {stats.countries}곳</p>
          <div className="legend conq-legend" aria-label="지도 색 설명">
            <span>많이 갈수록 진해요</span>
            {["1번", "2번", "3–4번", "5번+"].map((l, i) => <span key={l}><i style={{ background: `var(--v${i + 1})` }} />{l}</span>)}
          </div>
        </section>
        <section className="card conq-list">
          {rows.map((r) => (
            <button key={r.code} className="conq-row" onClick={() => go({ conq: false, region: r.code })}>
              <span>{shortSido(r.name)}</span>
              <Bar got={r.got} total={r.total} />
              <small>{r.total && r.got === r.total ? <b>완전 정복!</b> : `${r.got}/${r.total}`}</small>
            </button>
          ))}
        </section>
      </div>
    </main>
  );
}

export function Bar({ got, total }: { got: number; total: number }) {
  return <i className="conq-bar"><i style={{ width: `${total ? (got / total) * 100 : 0}%` }} /></i>;
}
