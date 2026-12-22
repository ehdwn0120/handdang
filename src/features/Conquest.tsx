// 정복 현황: 전국 시군구 N곳 중 M곳 + 시도별 막대
import { useMemo } from "react";
import type { TripFull } from "../data/repo";
import { childrenOf } from "../geo/regions";
import { allSgg, firstVisits, totalSgg } from "../lib/stats";
import { go } from "../lib/router";
import { Back } from "../ui/bits";
import { shortSido } from "./Recommend";
import "./extras.css";

export default function Conquest({ trips, countries }: { trips: TripFull[]; countries: number }) {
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
          <button className="icon-btn" onClick={() => history.back()} aria-label="뒤로"><Back /></button>
          <b>얼마나 가 봤을까</b>
          <span style={{ width: 44 }} />
        </div>
        <section className="card conq-hero">
          <p className="muted">전국 시군구</p>
          <p className="conq-big"><b>{got}</b>곳 <span>/ {total}곳</span></p>
          <Bar got={got} total={total} />
          <p className="muted conq-sub">다녀온 나라 {countries}곳</p>
        </section>
        <section className="card conq-list">
          {rows.map((r) => (
            <button key={r.code} className="conq-row" onClick={() => go({ conq: false, region: r.code })}>
              <span>{shortSido(r.name)}</span>
              <Bar got={r.got} total={r.total} />
              <small>{r.got}/{r.total}</small>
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
