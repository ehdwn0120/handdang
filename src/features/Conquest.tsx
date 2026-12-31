// 정복 현황: 전국 시군구 N곳 중 M곳 + 시도별 막대
import { useEffect, useMemo, useState } from "react";
import type { TripFull } from "../data/repo";
import { childrenOf, shortSido } from "../geo/regions";
import { allSgg, firstVisits, landPct, sggName, totalSgg } from "../lib/stats";
import { go, useRoute } from "../lib/router";
import { chainOf, daysLeft, keyRegion, monthQuest, kindOf, posesFor, questLand, quests, titleNow, titles, useAdj, weekLeft, weekQuest, type Quest } from "../lib/play";
import { today, usePrefs } from "../lib/store";
import { useMe } from "../sync/sync";
import { drawCert, drawLand } from "./brag";
import { useShare } from "./Share";
import { Pane, Row, Seg } from "../ui/Pane";
import { CATS, GIFTS, catNow, catSrc } from "../lib/cats";
import { Chevron } from "../ui/bits";
import { StampArt } from "../ui/StampArt";
import { Flags } from "./Hud";
import Land, { LandSeg } from "./Land";
import { isLand, landOf } from "../geo/lands";
import { GIFT_OPEN } from "./Nudge";
import "./extras.css";

type Props = { trips: TripFull[]; stats: { sido: number; trips: number }; abroad: { code: string; n: number }[] };
export default function Conquest(p: Props) {
  const l = landOf(useRoute().region), far = p.abroad.map((a) => a.code).filter(isLand);
  return l && far.includes(l.code) ? <Land key={l.code} land={l} far={far} trips={p.trips} /> : <Korea {...p} />;
}

function Korea({ trips, stats, abroad }: Props) {
  const { got, rows } = useMemo(() => {
    const fv = firstVisits(trips);
    const sets = allSgg();
    const rows = childrenOf("KR").map((s) => {
      const set = sets.get(s.code) ?? new Set<string>();
      return { code: s.code, name: s.name, total: set.size, got: [...set].filter((k) => fv.has(k)).length };
    }).sort((a, b) => b.got / (b.total || 1) - a.got / (a.total || 1) || b.got - a.got);
    return { got: fv.size, rows };
  }, [trips]);
  const [all, setAll] = useState(false);
  const total = totalSgg();
  const adj = useAdj();
  const { chain, q } = useMemo(() => ({ chain: chainOf(new Set(firstVisits(trips).keys())), q: quests(trips) }), [trips, adj]);
  const mq = useMemo(() => monthQuest(trips, today().slice(0, 7)), [trips]);
  const wq = useMemo(() => weekQuest(trips), [trips]);
  const team = useMe((s) => s.me?.team) || "우리 팀";
  const share = useShare();
  const pop = useRoute().pop;
  const { title, setTitle, cat: picked } = usePrefs(), cat = catNow(picked);
  const open = q.open.filter((x) => !questLand(x)).slice(0, 3), poses = posesFor(open), brief = posesFor([wq, mq, ...open.slice(0, 1)]);
  const ts = titles(q.best, q.done), mine = ts.filter((t) => t.got >= t.need), rest = ts.filter((t) => t.got < t.need), now = titleNow(ts, title);
  const gifts = GIFTS.filter((g) => q.best.length >= g[0]).length;
  const step = rest.find((t) => /^n\d/.test(t.id));
  const names = chain.lands.slice(0, 12).map(sggName).join(" · ") + (chain.lands.length > 12 ? ` 외 ${chain.lands.length - 12}곳` : "");
  return (
    <main className="page under-tabs" aria-label="우리 땅">
      <div className="page-inner">
        <div className="page-bar"><h1 className="page-title" style={{ paddingLeft: 8 }}>우리 땅</h1></div>
        <LandSeg now="KR" far={abroad.map((a) => a.code).filter(isLand)} />
        <section className="card conq-hero">
          <p className="muted">전국 시군구 {total}곳 중 {got}곳</p>
          <p className="conq-big"><b>{landPct(got)}</b>%</p>
          <Bar got={got} total={total} />
          <p className="muted conq-sub">여행 {stats.trips}번 · 시·도 {stats.sido}곳</p>
          {got > 0 && <button className="btn conq-brag" disabled={share.busy} onClick={() => void share.make(() => drawLand(trips, team), "handdang-우리땅", "우리 땅 지도 이미지")}>{share.busy ? "만드는 중…" : "우리 땅 자랑하기"}</button>}
          <div className="legend conq-legend" aria-label="지도 색 설명">
            <span>많이 갈수록 색이 달라져요</span>
            {["1번", "2번", "3–4번", "5번+"].map((l, i) => <span key={l}><i style={{ background: `var(--v${i + 1})` }} />{l}</span>)}
            <span><i style={{ background: "var(--plan)" }} />계획</span>
          </div>
        </section>
        {abroad.length > 0 && (
          <section className="card play-card">
            <h2 className="flags-h">다녀온 나라<b>{abroad.length}곳</b></h2>
            <div className="flags"><Flags list={all ? abroad : abroad.slice(0, 8)} /></div>
            {abroad.length > 8 && !all && <button className="btn flags-all" onClick={() => setAll(true)}>모두 보기</button>}
          </section>
        )}
        <button className="card play-card quests" onClick={() => go({ pop: "land-quest" })}>
          <span className="quests-h">퀘스트<small>모두 보기<Chevron /></small></span>
          {([[wq, "이번 주", weekLeft()], [mq, "이번 달", daysLeft()], ...(open[0] ? [[open[0], "곧 깨요", ""]] : [])] as [Quest, string, string][]).map(([x, when, left], i) => (
            <span key={when} className="quest">
              <img src={brief[i]} alt="" width={52} height={52} />
              <b>{x.title}</b><small>{x.got}/{x.need}</small>
              <em>{[when, x.got < x.need ? left : "성공!"].filter(Boolean).join(" · ")}</em>
            </span>
          ))}
        </button>
        <section className="card set-card">
          <Row label="지역별 정복" value={stats.sido ? `시·도 ${stats.sido}곳 시작` : "아직 없어요"} onClick={() => go({ pop: "land-area" })} />
          <Row label="예전에 다녀온 곳" value="한꺼번에 칠하기" onClick={() => go({ pop: "old" })} />
          <Row label="모은 도장" value={`${q.best.length}개`} onClick={() => go({ pop: "land-stamp" })} />
          <Row label="칭호" value={now?.name ?? "아직 없어요"} onClick={() => go({ pop: "land-title" })} />
          {adj && <Row label="땅 잇기" value={chain.lands.length > 1 ? `${chain.lands.length}곳 연결` : "아직 없어요"} onClick={() => go({ pop: "land-chain" })} />}
          <Row label="지도 위 고양이" sub={`선물 고양이 ${gifts}/${GIFTS.length}`} value={<img className="cat-now" src={catSrc(cat)} alt={catName(cat)} />} onClick={() => go({ pop: "land-cat" })} />
        </section>

        {pop === "land-quest" && (
          <Pane title="퀘스트">
            <section className="card play-card month-card" aria-label="이번 주 퀘스트">
              <h2 className="month-h">이번 주 퀘스트<small>{wq.got < wq.need ? weekLeft() : "성공!"}</small></h2>
              <div className="quest">
                <img src={posesFor([wq])[0]} alt="" width={76} height={76} />
                <b>{wq.title}</b><small>{wq.got}/{wq.need}</small>
                <Bar got={wq.got} total={wq.need} />
              </div>
              {wq.got < wq.need ? <button className="btn week-go" onClick={() => go(wq.kind === "old" || wq.kind === "first" ? { tab: "map", edit: "new" } : wq.kind === "plan" ? { tab: "map", edit: "plan" } : { tab: "timeline" })}>하러 가기</button>
                : <p className="muted month-who">{wq.who.length ? `${wq.who.join(", ")} 님 덕분에 깼어요. ` : ""}월요일에 새로 와요.</p>}
            </section>
            <section className="card play-card month-card" aria-label="이달의 퀘스트">
              <h2 className="month-h">{mq.month}월의 팀 퀘스트<small>{mq.got < mq.need ? daysLeft() : "성공!"}</small></h2>
              <div className="quest">
                <img src={posesFor([mq])[0]} alt="" width={76} height={76} />
                <b>{mq.title}</b><small>{mq.got}/{mq.need}</small>
                <Bar got={mq.got} total={mq.need} />
              </div>
              <p className="muted month-who">{mq.got >= mq.need ? "다 같이 해냈어요! 도장을 받았어요." : mq.who.length ? `${mq.who.join(", ")} 님이 보탰어요` : "팀원 누가 해도 함께 채워져요"}</p>
            </section>
            <section className="card play-card">
              <h2>곧 깰 수 있어요</h2>
              {open.map((x, i) => (
                <div key={x.id} className="quest">
                  <img src={poses[i]} alt="" width={76} height={76} />
                  <b>{x.title}</b><small>{x.got}/{x.need}</small>
                  <Bar got={x.got} total={x.need} />
                </div>
              ))}
            </section>
          </Pane>
        )}
        {pop === "land-area" && (
          <Pane title="지역별 정복">
            {rows.map((r) => (
              <div key={r.code} className="conq-line">
                <button className="conq-row" onClick={() => go({ tab: "map", region: r.code })}>
                  <span>{shortSido(r.name)}</span>
                  <Bar got={r.got} total={r.total} />
                  <small>{`${r.got}/${r.total}`}</small>
                </button>
                {r.total > 0 && r.got === r.total && <button className="conq-cert" disabled={share.busy} aria-label={`${shortSido(r.name)} 완전 정복 증명서`} onClick={() => void share.make(() => drawCert(r.code, trips, team), `handdang-${shortSido(r.name)}`, `${shortSido(r.name)} 완전 정복 증명서`)}>증명서</button>}
              </div>
            ))}
          </Pane>
        )}
        {pop === "land-stamp" && (
          <Pane title={`모은 도장 ${q.best.length}개`}>
            {q.best.length ? <ul className="stamps">{q.best.map((x) => <li key={x.id}><i><StampArt kind={kindOf(x)} /></i>{x.title}</li>)}</ul>
              : <p className="chain-n">퀘스트를 깨면 도장이 모여요.</p>}
          </Pane>
        )}
        {pop === "land-title" && (
          <Pane title="칭호">
            {mine.length > 0 ? (
              <>
                <p className="muted chain-names">마음에 드는 칭호를 누르면 지도 위에 달려요.</p>
                <div className="titles" role="group" aria-label="얻은 칭호">
                  {mine.map((t) => <button key={t.id} aria-pressed={t === now} onClick={() => setTitle(t.id)}>{t.name}</button>)}
                </div>
              </>
            ) : <p className="chain-n">첫 도장을 받으면 칭호가 생겨요.</p>}
            {step && <div className="quest title-next"><b>다음 칭호까지 도장 {step.need - step.got}개</b><small>{step.got}/{step.need}</small><Bar got={step.got} total={step.need} /></div>}
            {rest.length > 0 && <><h3 className="set-line">숨은 칭호 {rest.length}개</h3><ul className="title-rest">{rest.map((t) => <li key={t.id}><b>???</b><span>{t.hint}</span>{t.need > 1 && <small>{t.got}/{t.need}</small>}</li>)}</ul></>}
          </Pane>
        )}
        {pop === "land-cat" && <CatPick cat={cat} stamps={q.best.length} />}
        {pop === "land-chain" && (
          <Pane title="땅 잇기">
            <p className="chain-n">{chain.lands.length > 1 ? <>가장 큰 우리 땅 <b>{chain.lands.length}곳 연결</b></> : "아직 이어진 땅이 없어요."}</p>
            {chain.lands.length > 1 && <p className="muted chain-names">{names}</p>}
            {chain.next && <button className="btn chain-next" onClick={() => go({ tab: "map", region: keyRegion(chain.next!.key) })}><span><b>{sggName(chain.next.key)}</b>에 가면 땅 {chain.next.size}곳이 이어져요</span></button>}
          </Pane>
        )}
        {share.sheet}
      </div>
    </main>
  );
}

const GIFT = "선물";
const catName = (id: string) => Object.keys(CATS).find((n) => CATS[n].includes(id)) ?? GIFT;
function CatPick({ cat, stamps }: { cat: string; stamps: number }) {
  const [who, setWho] = useState(() => (sessionStorage.getItem(GIFT_OPEN) ? GIFT : catName(cat)));
  useEffect(() => sessionStorage.removeItem(GIFT_OPEN), []);
  const next = GIFTS.find((g) => g[0] > stamps);
  return (
    <Pane title="지도 위 고양이">
      <div className="cat-show" aria-hidden="true"><img key={cat} src={catSrc(cat)} alt="" /></div>
      <Seg value={who} onPick={setWho} items={[...Object.keys(CATS), GIFT].map((n) => [n, n])} />
      <div className="cat-pick" role="group" aria-label={who}>
        {who === GIFT ? GIFTS.map(([need, id, name]) => (
          <button key={id} disabled={stamps < need} aria-pressed={id === cat} aria-label={stamps < need ? `${name}, 도장 ${need}개 모으면 열려요` : name} onClick={() => usePrefs.getState().setCat(id)}>
            <img src={catSrc(id)} alt="" />{stamps < need && <small>도장 {need}개</small>}
          </button>
        )) : CATS[who].map((id, i) => <button key={id} aria-pressed={id === cat} aria-label={`${who} ${i + 1}`} onClick={() => usePrefs.getState().setCat(id)}><img src={catSrc(id)} alt="" /></button>)}
      </div>
      <p className="muted set-note cat-note">{who === GIFT && next ? `도장 ${next[0] - stamps}개를 더 모으면 ${next[2]}!` : "이 폰에서만 바뀌어요"}</p>
    </Pane>
  );
}

export function Bar({ got, total }: { got: number; total: number }) {
  return <i className="conq-bar"><i style={{ width: `${total ? (got / total) * 100 : 0}%` }} /></i>;
}
