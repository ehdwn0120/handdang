import { MODES, useMode, type Mode } from "../lib/fit";

/** 아이와 · 부모님과 · 비 오는 날. 다시 누르면 꺼짐 */
export default function Modes() {
  const { mode, set } = useMode();
  return (
    <>
      <div className="modes" role="group" aria-label="누구와, 어떤 날">
        {(Object.keys(MODES) as Mode[]).map((m) => <button key={m} aria-pressed={mode === m} onClick={() => set(mode === m ? null : m)}>{MODES[m].name}</button>)}
      </div>
      {mode && <p className="modes-note">{mode === "rain" ? "실내라고 분명한 곳만 골라요." : "종류가 분명한 곳만 골라요."} {{ kid: "유모차와 나이 제한은", elder: "계단과 걷는 거리는", rain: "쉬는 날은" }[mode]} 가기 전에 확인해 주세요.</p>}
    </>
  );
}
