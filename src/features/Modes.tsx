import { useRef } from "react";
import { CONDS, FITS, loosen, possible, useFit, WANTS, type Cond, type Want } from "../lib/fit";

/** 누구와 · 어떤 날 셋과, 옆으로 밀어 고르는 하고 싶은 것. 여러 개를 겹쳐 고름. 다시 누르면 꺼짐 */
export default function Modes() {
  const { on, toggle } = useFit(), row = useRef<HTMLDivElement>(null);
  const wants = Object.keys(WANTS) as Want[], picked = wants.filter((w) => on.includes(w));
  const tail = [on.includes("kid") && "유모차와 나이 제한", on.includes("elder") && "계단과 걷는 거리", "쉬는 날"].filter(Boolean).join(", ");
  return (
    <>
      <div className="modes" role="group" aria-label="누구와, 어떤 날">
        {(Object.keys(CONDS) as Cond[]).map((c) => <button key={c} aria-pressed={on.includes(c)} onClick={() => toggle(c)}>{CONDS[c]}</button>)}
      </div>
      <div className="wants" role="group" aria-label="하고 싶은 것" ref={row}>
        {[...picked, ...wants.filter((w) => !picked.includes(w))].map((w) => (
          <button key={w} aria-pressed={on.includes(w)} disabled={!on.includes(w) && !possible(w, on)} onClick={() => { toggle(w); if (!on.includes(w)) row.current?.scrollTo({ left: 0, behavior: "smooth" }); }}>{WANTS[w]}</button>
        ))}
      </div>
      {on.length > 0 && <p className="modes-note">{on.includes("rain") ? "실내라고 분명한 곳만 골라요." : "종류가 분명한 곳만 골라요."} {tail}은 가기 전에 확인해 주세요.</p>}
    </>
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
