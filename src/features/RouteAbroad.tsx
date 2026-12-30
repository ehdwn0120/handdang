// 해외 추천 화면 '가는 길' 칸: 덜 움직이는 순서 · 사이 거리 · 구글 지도로 넘기기 (도로 시간과 경치 좋은 길은 국내 자료뿐)
import { useState } from "react";
import { keyOf, type Pick } from "../lib/cart";
import { distM, fmtDist } from "../lib/here";
import { dayLinks, wayLink } from "../lib/poi";
import { dayOrder } from "../lib/route";

export default function RouteAbroad({ title, picks }: { title: string; picks: Pick[] }) {
  const [manual, setManual] = useState<string[] | null>(null); // 직접 바꾼 순서
  const hits = picks.map((p) => p.hit);
  // 직접 바꾼 순서는 곳이 그대로일 때만 살아 있음 (더 추가하거나 빼면 다시 추천 순서로)
  const hand = manual?.length === hits.length && hits.every((h) => manual.includes(keyOf(h))) ? manual.map((k) => hits.find((h) => keyOf(h) === k)!) : null;
  const order = hand ?? dayOrder(hits), leg = (i: number) => distM(order[i - 1], order[i]);
  const up = (i: number) => { const ks = order.map(keyOf); [ks[i - 1], ks[i]] = [ks[i], ks[i - 1]]; setManual(ks); };
  const links = dayLinks(order), out = { target: "_blank", rel: "noopener noreferrer" };

  return (
    <section className="rec-sec route-box">
      <div className="rec-head"><h3>{title}</h3></div>
      {!order.length && <p className="route-sum">가고 싶은 곳을 추가하면 도는 순서와 길을 보여 드려요.</p>}
      {order.length > 1 && <p className="route-note flat">{hand ? <>직접 정한 순서예요. <button className="link-btn" onClick={() => setManual(null)}>추천 순서로</button></> : "덜 움직이는 순서예요"} · 모두 {fmtDist(order.reduce((a, _, i) => a + (i ? leg(i) : 0), 0))}</p>}
      {order.length > 0 && (
        <ol className="route-list">
          {order.map((h, i) => (
            <li key={keyOf(h)}>
              <i>{i + 1}</i>
              <span><b>{h.name}</b>{i > 0 && <a className="route-leg" href={dayLinks([order[i - 1], h])[0].href} {...out} aria-label={`${order[i - 1].name}에서 ${h.name}까지 길 보기`}>앞 장소에서 {fmtDist(leg(i))} · <em>길 보기 ›</em></a>}</span>
              {i > 0 && <button onClick={() => up(i)} aria-label={`${h.name} 앞으로 옮기기`}>↑</button>}
            </li>
          ))}
        </ol>
      )}
      {order.length > 0 && (
        <div className="route-go">
          {order.length === 1 && <a className="btn btn-soft" href={wayLink(order[0].name, order[0])} {...out}>구글 지도에서 가는 길</a>}
          {links.map((l) => <a key={l.from} className="btn btn-soft" href={l.href} {...out}>{links.length > 1 ? `구글 지도에서 ${l.from}~${l.to}번 경로 보기` : "구글 지도에서 경로 보기"}</a>)}
        </div>
      )}
      {order.length > 1 && <p className="route-note flat">거리는 직선거리예요. 걷기와 전철은 구글 지도에서 고를 수 있어요.</p>}
    </section>
  );
}
