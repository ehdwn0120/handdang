// 해외 경로: 약도 · 덜 움직이는 순서 · 사이 거리 · 구글 지도로 넘기기 (도로 시간과 경치 좋은 길은 국내 자료뿐)
import RouteMap from "../map/RouteMap";
import { distM, fmtDist } from "../lib/here";
import { dayLinks, legLink, wayLink, type PoiHit } from "../lib/poi";
import { dayOrder, idOf } from "../lib/route";

export default function RouteAbroad({ hits, manual, onManual, saved }: { hits: PoiHit[]; manual: string[] | null; onManual: (ids: string[] | null) => void; saved?: boolean }) {
  // 직접 바꾼 순서는 곳이 그대로일 때만 살아 있음 (더 추가하거나 빼면 다시 추천 순서로)
  const hand = manual?.length === hits.length && hits.every((h) => manual.includes(idOf(h))) ? manual.map((k) => hits.find((h) => idOf(h) === k)!) : null;
  const best = dayOrder(hits), order = hand ?? best, custom = order.some((h, i) => h !== best[i]), leg = (i: number) => distM(order[i - 1], order[i]);
  const up = (i: number) => { const ks = order.map(idOf); [ks[i - 1], ks[i]] = [ks[i], ks[i - 1]]; onManual(ks); };
  const links = dayLinks(order), out = { target: "_blank", rel: "noopener noreferrer" };

  return (
    <>
    <RouteMap stops={order} />
    <section className="route-box">
      {order.length > 1 && <p className="route-note flat">{custom ? <>{saved ? "계획에 저장한 순서예요." : "직접 정한 순서예요."} <button className="link-btn" onClick={() => onManual(saved ? best.map(idOf) : null)}>추천 순서로</button></> : "덜 움직이는 순서예요"} · 모두 {fmtDist(order.reduce((a, _, i) => a + (i ? leg(i) : 0), 0))}</p>}
        <ol className="route-list">
          {order.map((h, i) => (
            <li key={idOf(h)}>
              <i>{i + 1}</i>
              <span><b>{h.name}</b>{i > 0 && <a className="route-leg" href={legLink(order[i - 1], h)} {...out} aria-label={`${order[i - 1].name}에서 ${h.name}까지 길 보기`}>앞 장소에서 {fmtDist(leg(i))} · <em>길 보기 ›</em></a>}</span>
              {i > 0 && <button onClick={() => up(i)} aria-label={`${h.name} 앞으로 옮기기`}>↑</button>}
            </li>
          ))}
        </ol>
        <div className="route-go">
          {order.length === 1 && <a className="btn btn-soft" href={wayLink(order[0].name, order[0])} {...out}>구글 지도에서 가는 길</a>}
          {links.map((l) => <a key={l.from} className="btn btn-soft" href={l.href} {...out}>{links.length > 1 ? `구글 지도에서 ${l.from}~${l.to}번 경로 보기` : "구글 지도에서 경로 보기"}</a>)}
        </div>
      {order.length > 1 && <p className="route-note flat">거리는 직선거리예요. 전철 길은 장소마다 있는 '길 보기'에서 볼 수 있어요.</p>}
    </section>
    </>
  );
}
