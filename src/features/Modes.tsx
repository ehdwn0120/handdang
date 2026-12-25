import { useState } from "react";
import { FITS, flip, loosen, monthOf, possible, SKY, useFit, WANTS, WHO, type Fit, type Sky, type Want, type Who } from "../lib/fit";
import { back, usePop } from "../lib/router";
import { useDates } from "../lib/store";
import { X } from "../ui/bits";
import { useModal } from "../ui/Pane";
import DatePick from "./DatePick";

const KID = "아쿠아리움, 동물원, 과학관, 테마파크", ELDER = "온천, 수목원, 고궁과 절, 유람선";
/** 고르기 전에 무엇이 나오는지 (lib/fit.ts의 종류 표와 같게) */
const WHO_SAY: Record<Who, string> = { couple: "거리 산책, 전망 좋은 곳, 유람선, 공방", kid: KID, elder: ELDER, friend: "테마파크, 체험, 시장, 드라이브", family: "아이도 부모님도 편한 과학관, 온천, 수목원" };
const SKY_SAY: Record<Sky, string> = { rain: "박물관, 아쿠아리움처럼 젖지 않는 곳", hot: "바다, 계곡, 워터파크, 시원한 실내", cold: "온천, 찜질방, 눈썰매장, 따뜻한 실내" };

/** 언제 · 누구와 · 날씨 · 하고 싶은 것. 누른 칸의 것만 아래에서 열림 */
export default function Modes() {
  const { dates, setDates } = useDates(), on = useFit((s) => s.on);
  const cell = (pop: string, title: string, table: object) => {
    const names = on.filter((f) => f in table).map((f) => FITS[f]);
    return <Cell pop={pop} title={title} text={names.length > 2 ? `${names[0]} 외 ${names.length - 1}개` : names.join(", ")} />;
  };
  const who = usePop("who").on, sky = usePop("sky").on, want = usePop("want").on;
  return (
    <div className="when">
      <DatePick value={dates} onChange={setDates} cell />
      {cell("who", "누구와", WHO)}{cell("sky", "날씨", SKY)}{cell("want", "하고 싶은 것", WANTS)}
      {who && <One title="누구와 가요?" table={WHO} say={WHO_SAY} />}
      {sky && <One title="날씨는 어때요?" table={SKY} say={SKY_SAY} />}
      {want && <Wants m={monthOf(dates[0])} />}
    </div>
  );
}

function Cell({ pop, title, text }: { pop: string; title: string; text: string }) {
  return <button onClick={usePop(pop).open}><small>{title}</small><b className={text ? "on" : "no"}>{text || "상관없어요"}</b></button>;
}

function Sheet({ title, children }: { title: string; children: React.ReactNode }) {
  const box = useModal<HTMLElement>(back);
  return (
    <div className="ps-back" onClick={(e) => e.target === e.currentTarget && back()}>
      <section ref={box} className="fit" role="dialog" aria-modal="true" aria-label={title}>
        <div className="fit-head"><h2>{title}</h2><button className="icon-btn" onClick={back} aria-label="닫기"><X /></button></div>
        {children}
      </section>
    </div>
  );
}

/** 하나만 고름. 누르면 바로 닫힘 */
function One<K extends Who | Sky>({ title, table, say }: { title: string; table: Record<K, string>; say: Record<K, string> }) {
  const { on, set } = useFit(), rest = on.filter((f) => !(f in table));
  const pick = (f?: Fit) => { set(f ? flip(rest, f) : rest); back(); };
  return (
    <Sheet title={title}>
      <div className="fit-list">
        {(Object.keys(table) as K[]).map((k) => <button key={k} aria-pressed={on.includes(k)} onClick={() => pick(k)}><b>{table[k]}</b><small>{say[k]}</small></button>)}
      </div>
      <button className="fit-none" onClick={() => pick()}>상관없어요</button>
    </Sheet>
  );
}

function Wants({ m }: { m: number }) {
  const { on: was, set } = useFit(), [on, setOn] = useState(was);
  return (
    <Sheet title="뭐 하고 싶어요?">
      <div className="fit-two">
        {(Object.keys(WANTS) as Want[]).map((w) => <button key={w} aria-pressed={on.includes(w)} disabled={!on.includes(w) && !possible(w, on, m)} onClick={() => setOn(flip(on, w))}>{WANTS[w]}</button>)}
      </div>
      <p>여러 개 골라도 돼요. 쉬는 날은 가기 전에 확인해 주세요.</p>
      <button className="btn btn-primary" onClick={() => { set(on); back(); }}>이대로 찾기</button>
    </Sheet>
  );
}

/** 맞는 곳이 없을 때: 억지로 채우지 않고, 하나씩 빼 볼 수 있게 */
export function NoFit() {
  const { on, toggle } = useFit(), off = loosen(on), many = on.length > 1 && off.length > 0;
  return (
    <>
      <p>{many ? "고른 조건에 다 맞는 곳은 없어요." : "이 근처에서 조건에 맞는 곳을 찾지 못했어요."}<br />{off.length ? "조건을 하나 빼 볼까요?" : "다른 동네를 골라 보세요."}</p>
      {off.length > 0 && <div className="fit-off">{off.map((f) => <button key={f} className="btn" onClick={() => toggle(f)}>{FITS[f]} 빼기</button>)}</div>}
    </>
  );
}
