// 정복 현황: 전국 시군구 N곳 중 M곳 + 시도별 막대
import { useMemo, useState } from "react";
import type { TripFull } from "../data/repo";
import { childrenOf, shortSido } from "../geo/regions";
import { allSgg, firstVisits, landPct, sggName, totalSgg } from "../lib/stats";
import { back, go } from "../lib/router";
import { chainOf, keyRegion, kindOf, posesFor, quests, titleNow, titles, useAdj } from "../lib/play";
import { usePrefs } from "../lib/store";
import { useMe } from "../sync/sync";
import { Back } from "../ui/bits";
import { StampArt } from "../ui/StampArt";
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
  const owner = useMe((s) => s.me?.role === "owner");
  const { chain, q } = useMemo(() => ({ chain: chainOf(new Set(firstVisits(trips).keys())), q: quests(trips) }), [trips, adj]);
  const [allStamps, setAllStamps] = useState(false), [allTitles, setAllTitles] = useState(false);
  const { title, setTitle } = usePrefs();
  const open = q.open.slice(0, 3), poses = posesFor(open);
  const ts = titles(q.best, q.done), mine = ts.filter((t) => t.got >= t.need), rest = ts.filter((t) => t.got < t.need), now = titleNow(ts, title);
  const step = rest.find((t) => /^n\d/.test(t.id));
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
          {owner && <button className="btn chain-next" onClick={() => go({ pop: "team" })}>우리 팀에 부르기</button>}
          <div className="legend conq-legend" aria-label="지도 색 설명">
            <span>많이 갈수록 진해요</span>
            {["1번", "2번", "3–4번", "5번+"].map((l, i) => <span key={l}><i style={{ background: `var(--v${i + 1})` }} />{l}</span>)}
          </div>
        </section>
        <section className="card play-card">
          <h2>퀘스트</h2>
          {open.map((x, i) => (
            <div key={x.id} className="quest">
              <img src={poses[i]} alt="" width={76} height={76} />
              <b>{x.title}</b><small>{x.got}/{x.need}</small>
              <Bar got={x.got} total={x.need} />
            </div>
          ))}
        </section>
        <section className="card play-card">
          <h2>칭호</h2>
          {mine.length > 0 ? (
            <>
              <p className="muted chain-names">마음에 드는 칭호를 누르면 지도 위에 달려요.</p>
              <div className="titles" role="group" aria-label="얻은 칭호">
                {mine.map((t) => <button key={t.id} aria-pressed={t === now} onClick={() => setTitle(t.id)}>{t.name}</button>)}
              </div>
            </>
          ) : <p className="chain-n">첫 도장을 받으면 칭호가 생겨요.</p>}
          {step && <div className="quest title-next"><b>다음 칭호까지 도장 {step.need - step.got}개</b><small>{step.got}/{step.need}</small><Bar got={step.got} total={step.need} /></div>}
          {allTitles && <ul className="title-rest">{rest.map((t) => <li key={t.id}><b>???</b><span>{t.hint}</span>{t.need > 1 && <small>{t.got}/{t.need}</small>}</li>)}</ul>}
          {rest.length > 0 && <button className="btn chain-next" aria-expanded={allTitles} onClick={() => setAllTitles(!allTitles)}>{allTitles ? "접기" : `숨은 칭호 ${rest.length}개 보기`}</button>}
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
            <ul className="stamps">{(allStamps ? q.best : q.best.slice(0, 3)).map((x) => <li key={x.id}><i><StampArt kind={kindOf(x)} /></i>{x.title}</li>)}</ul>
            {q.best.length > 3 && <button className="btn chain-next" aria-expanded={allStamps} onClick={() => setAllStamps(!allStamps)}>{allStamps ? "접기" : `${q.best.length - 3}개 더 보기`}</button>}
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
