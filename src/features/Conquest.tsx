// 정복 현황: 전국 시군구 N곳 중 M곳 + 시도별 막대
import { useMemo } from "react";
import type { TripFull } from "../data/repo";
import { childrenOf, shortSido } from "../geo/regions";
import { allSgg, firstVisits, landPct, sggName, totalSgg } from "../lib/stats";
import { back, go } from "../lib/router";
import { chainOf, keyRegion, quests, useAdj } from "../lib/play";
import { Back, Paw } from "../ui/bits";
import { CatSay } from "./Hud";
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
  const adj = useAdj();
  const { chain, q } = useMemo(() => ({ chain: chainOf(new Set(firstVisits(trips).keys())), q: quests(trips) }), [trips, adj]);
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
        <section className="card play-card">
          <h2>퀘스트</h2>
          <CatSay who="nyang">{q.best.length ? `도장 ${q.best.length}개 모았어! 다음은 이거 어때?` : "도장을 모아 보자!"}</CatSay>
          {q.open.slice(0, 3).map((x) => (
            <div key={x.id} className="quest">
              <b>{x.title}</b><small>{x.got}/{x.need}</small>
              <Bar got={x.got} total={x.need} />
            </div>
          ))}
        </section>
        {adj && chain.lands.length > 0 && (
          <section className="card play-card">
            <h2>땅 잇기</h2>
            <p className="chain-n">{chain.lands.length > 1 ? <>가장 큰 우리 땅 <b>{chain.lands.length}곳 연결</b></> : "아직 이어진 땅이 없어요."}</p>
            {chain.lands.length > 1 && <p className="muted chain-names">{chain.lands.slice(0, 12).map(sggName).join(" · ")}{chain.lands.length > 12 && ` 외 ${chain.lands.length - 12}곳`}</p>}
            {chain.next && <button className="btn chain-next" onClick={() => go({ conq: false, region: keyRegion(chain.next!.key) })}><span><b>{sggName(chain.next.key)}</b>에 가면 땅 {chain.next.size}곳이 이어져요</span></button>}
          </section>
        )}
        {q.best.length > 0 && (
          <section className="card play-card">
            <h2>모은 도장 {q.best.length}개</h2>
            <ul className="stamps">{q.best.map((x) => <li key={x.id}><i><Paw size={26} /></i>{x.title}</li>)}</ul>
          </section>
        )}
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
