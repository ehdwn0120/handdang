// 담은 곳 모아보기: 동네별로 보고, ×로 바로 빼고, 실수하면 되돌리기
import { useEffect, useState } from "react";
import type { Mark } from "../data/db";
import { keyOf, useCart, type Pick } from "../lib/cart";
import { objJosa } from "../lib/josa";
import type { PoiHit } from "../lib/poi";
import { back, go } from "../lib/router";
import { photoFor } from "../lib/tour";
import { ask } from "../lib/Dialog";
import { isMine, myId, pawsOf, togglePaw, usePaws } from "../lib/marks";
import { KindIcon, Paw, X } from "../ui/bits";
import { useModal } from "../ui/Pane";
import { placeName } from "./Recommend";

export default function CartSheet({ code, trip }: { code: string; trip: Set<string> }) {
  const box = useModal<HTMLDivElement>(back);
  const { picks, set } = useCart();
  const paws = usePaws();
  const [undo, setUndo] = useState<{ before: Pick[]; text: string } | null>(null);
  const mine = picks.filter((p) => trip.has(p.code)), rest = picks.filter((p) => !trip.has(p.code));
  const remove = (p: Pick) => { setUndo({ before: picks, text: `${p.hit.name}${objJosa(p.hit.name)} 뺐어요` }); set(picks.filter((x) => x !== p)); };
  const clear = async () => {
    if (picks.some((p) => p.by !== myId()) && !(await ask({ title: "모두 비울까요?", message: "다른 가족이 담은 곳도 함께 비워져요.", ok: "비우기", danger: true }))) return;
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
      <div ref={box} className="ps cart" role="dialog" aria-modal="true" aria-label="담은 곳">
        <div className="ps-handle" />
        <div className="cart-head">
          <h2>함께 담은 곳 {mine.length > 0 && <em>{mine.length}</em>}</h2>
          {picks.length > 0 && <button className="cart-clear" onClick={clear}>모두 비우기</button>}
          <button className="icon-btn" onClick={back} aria-label="닫기"><X /></button>
        </div>
        {!picks.length && <p className="cart-none">담은 곳이 없어요.<br />마음에 드는 곳에서 '담기'를 눌러 보세요.</p>}
        {groups(mine)}
        {rest.length > 0 && <p className="cart-other">떨어진 지역이라 따로 담아 뒀어요</p>}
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
      <span className="cart-name"><b>{h.name}</b><small>{[h.poi.category.split(" > ").at(-1) || h.poi.address, p.author && `${p.author} 담음`].filter(Boolean).join(" · ")}</small></span>
      <button className="cart-paw" aria-pressed={on} aria-label={`${h.name}, 여기 가자 ${all.length}명${all.length ? `: ${all.map((m) => m.author || "가족").join(", ")}` : ""}`} onClick={() => p.id && void togglePaw(p.id)}><Paw size={18} />{all.length || "가자"}</button>
      <button className="icon-btn" onClick={onRemove} aria-label={`${h.name} 빼기`}><X size={18} /></button>
    </li>
  );
}

/** 작은 사진. 없으면 찾아 옴 (카드에서 이미 찾은 사진이면 바로) */
export function Thumb({ hit: h, img: own, kind }: { hit: PoiHit; img?: string; kind: Pick["kind"] }) {
  const [img, setImg] = useState(own ?? "");
  useEffect(() => {
    if (own) return;
    let live = true;
    void photoFor(h.name, h.poi.address.split(" ").slice(0, 2).join(" ")).then((ph) => live && ph && setImg(ph.uri));
    return () => { live = false; };
  }, [own, h.name, h.poi.address]);
  return <span className="cart-img" style={img ? { backgroundImage: `url(${img})` } : undefined} aria-hidden="true">{!img && <KindIcon kind={kind} size={22} />}</span>;
}
