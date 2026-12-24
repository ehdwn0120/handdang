import { useState } from "react";
import { CONDS, FITS, flip, loosen, possible, useFit, WANTS, type Cond, type Want } from "../lib/fit";
import { back, usePop } from "../lib/router";
import { X } from "../ui/bits";

/** 날짜 옆 "조건" 단추. 누르면 아래에서 열한 가지가 펼쳐지고, 여러 개를 겹쳐 고름 */
export default function Modes() {
  const n = useFit((s) => s.on.length), sheet = usePop("fit");
  return (
    <>
      <button className={`fit-btn${n ? " on" : ""}`} onClick={sheet.open} aria-label={n ? `조건 ${n}개 고름, 바꾸기` : "조건 고르기"}>조건{n > 0 && ` ${n}`}</button>
      {sheet.on && <Sheet />}
    </>
  );
}

function Sheet() {
  const { on: was, set } = useFit(), [on, setOn] = useState(was);
  const tail = [on.includes("kid") && "유모차와 나이 제한", on.includes("elder") && "계단과 걷는 거리", "쉬는 날"].filter(Boolean).join(", ");
  return (
    <div className="ps-back" onClick={(e) => e.target === e.currentTarget && back()}>
      <section className="fit" role="dialog" aria-label="조건 고르기">
        <div className="fit-head"><h2>어떤 여행이에요?</h2><button className="icon-btn" onClick={back} aria-label="닫기"><X /></button></div>
        <h3>누구와, 어떤 날</h3>
        <div className="fit-chips">
          {(Object.keys(CONDS) as Cond[]).map((c) => <button key={c} aria-pressed={on.includes(c)} onClick={() => setOn(flip(on, c))}>{CONDS[c]}</button>)}
        </div>
        <h3>하고 싶은 것</h3>
        <div className="fit-chips">
          {(Object.keys(WANTS) as Want[]).map((w) => <button key={w} aria-pressed={on.includes(w)} disabled={!on.includes(w) && !possible(w, on)} onClick={() => setOn(flip(on, w))}>{WANTS[w]}</button>)}
        </div>
        <p>{tail}은 가기 전에 확인해 주세요.</p>
        <button className="btn btn-primary" onClick={() => { set(on); back(); }}>이대로 찾기</button>
      </section>
    </div>
  );
}

/** 맞는 곳이 없을 때: 억지로 채우지 않고, 하나씩 빼 볼 수 있게 */
export function NoFit() {
  const { on, toggle } = useFit(), off = loosen(on), many = on.length > 1 && off.length > 0;
  return (
    <>
      <p>{many ? "고른 조건에 다 맞는 곳은 없어요." : "이 근처에서는 분명한 곳을 찾지 못했어요."}<br />{many ? "하나를 빼 볼까요?" : "잘 모르는 곳은 권하지 않을게요."}</p>
      {off.length > 0 && <div className="fit-off">{off.map((f) => <button key={f} className="btn" onClick={() => toggle(f)}>{FITS[f]} 빼기</button>)}</div>}
    </>
  );
}
