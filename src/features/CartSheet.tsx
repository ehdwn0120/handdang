// 가고 싶은 곳: 내가 고른 곳(나만 보임) → 팀에 담기 → 팀이 함께 담은 곳. 동네별로 보고, ×로 바로 빼고, 실수하면 되돌리기
import { useEffect, useState } from "react";
import type { Mark } from "../data/db";
import { keyOf, useCart, type Pick } from "../lib/cart";
import { objJosa } from "../lib/josa";
import type { PoiHit } from "../lib/poi";
import { back, go } from "../lib/router";
import { photoFor, useBadPics } from "../lib/tour";
import { ask } from "../lib/Dialog";
import { isMine, myId, pawsOf, togglePaw, usePaws } from "../lib/marks";
import { KindIcon, Paw, X } from "../ui/bits";
import { useModal } from "../ui/Pane";
import { placeName } from "./Recommend";

export default function CartSheet({ code, trip }: { code: string; trip: Set<string> }) {
  const box = useModal<HTMLDivElement>(back);
  const { picks, set, share } = useCart();
  const paws = usePaws();
  const [undo, setUndo] = useState<{ before: Pick[]; text: string } | null>(null);
  const own = picks.filter((p) => p.own), team = picks.filter((p) => !p.own);
  const near = team.filter((p) => trip.has(p.code)), rest = team.filter((p) => !trip.has(p.code));
  const remove = (p: Pick) => { setUndo({ before: picks, text: `${p.hit.name}${objJosa(p.hit.name)} 뺐어요` }); set(picks.filter((x) => x !== p)); };
  const clear = async () => {
    if (team.some((p) => p.by !== myId()) && !(await ask({ title: "모두 비울까요?", message: "다른 팀원이 추가한 곳도 함께 비워져요.", ok: "비우기", danger: true }))) return;
    setUndo({ before: picks, text: "모두 비웠어요" }); set([]); };

  const groups = (list: Pick[]) => [...new Set(list.map((p) => p.code))].sort((a, b) => Number(b === code) - Number(a === code)).map((c) => {
    const xs = list.filter((p) => p.code === c);
    return (
      <section key={c} className="cart-sec">
        <button className="cart-place" onClick={() => go({ region: c }, { replace: true })}><b>{placeName(c)}</b><i>{xs.length}</i><span>추천 보기 ›</span></button>
        <ul>{xs.map((p) => <Row key={p.id ?? keyOf(p.hit)} p={p} paws={paws.filter((m) => m.target === p.id)} onRemove={() => remove(p)} />)}</ul>
      </section>
    );
  });

  return (
    <div className="ps-back" onClick={(e) => e.target === e.currentTarget && back()}>
      <div ref={box} className="ps cart" role="dialog" aria-modal="true" aria-label="추가한 곳">
        <div className="ps-handle" />
        <div className="cart-head">
          <h2>가고 싶은 곳</h2>
          {picks.length > 0 && <button className="cart-clear" onClick={clear}>모두 비우기</button>}
          <button className="icon-btn" onClick={back} aria-label="닫기"><X /></button>
        </div>
        {!picks.length && <p className="cart-none">추가한 곳이 없어요.<br />마음에 드는 곳에서 '추가'를 눌러 보세요.</p>}
        {own.length > 0 && <section className="cart-part" aria-label="내가 고른 곳">
          <div className="cart-part-h"><span><b>내가 고른 곳 <em>{own.length}</em></b><small>아직 나만 보여요</small></span><button className="btn btn-primary btn-sm" onClick={() => { setUndo({ before: picks, text: "팀에 담았어요" }); share(); }}>팀에 담기</button></div>
          {groups(own)}
        </section>}
        {team.length > 0 && <div className="cart-part-h"><span><b>팀이 함께 담은 곳 <em>{team.length}</em></b><small>가고 싶으면 '가자'를 눌러요</small></span></div>}
        {groups(near)}
        {rest.length > 0 && <p className="cart-other">떨어진 지역이라 따로 모아 뒀어요</p>}
        {groups(rest)}
        {undo && <div className="cart-undo" role="status"><span>{undo.text}</span><button onClick={() => { set(undo.before); setUndo(null); }}>되돌리기</button></div>}
      </div>
    </div>
  );
}

function Row({ p, paws, onRemove }: { p: Pick; paws: Mark[]; onRemove: () => void }) {
  const h = p.hit, all = pawsOf(paws), on = all.some(isMine);
  return (
    <li>
      <Thumb hit={h} img={p.img} kind={p.kind} />
      <span className="cart-name"><b>{h.name}</b><small>{[h.poi.category.split(" > ").at(-1) || h.poi.address, !p.own && p.author && `${p.author} 추가`].filter(Boolean).join(" · ")}</small></span>
      {!p.own && <button className="cart-paw" aria-pressed={on} aria-label={`${h.name}, 여기 가자 ${all.length}명${all.length ? `: ${all.map((m) => m.author || "팀원").join(", ")}` : ""}`} onClick={() => p.id && void togglePaw(p.id)}><Paw size={18} />{all.length || "가자"}</button>}
      <button className="icon-btn" onClick={onRemove} aria-label={`${h.name} 빼기`}><X size={18} /></button>
    </li>
  );
}

/** 작은 사진. 없으면 찾아 옴 (카드에서 이미 찾은 사진이면 바로) */
export function Thumb({ hit: h, img: own, kind }: { hit: PoiHit; img?: string; kind: Pick["kind"] }) {
  const [img, setImg] = useState(own ?? ""), bad = useBadPics();
  useEffect(() => {
    if (own) return;
    let live = true;
    void photoFor(h).then((ph) => live && ph && setImg(ph.uri));
    return () => { live = false; };
  }, [own, h, bad]);
  return <span className="cart-img" style={img ? { backgroundImage: `url(${img})` } : undefined} aria-hidden="true">{!img && <KindIcon kind={kind} size={22} />}</span>;
}
