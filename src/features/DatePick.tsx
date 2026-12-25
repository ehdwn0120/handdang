// 날짜 고르기 (숙박 앱 방식): 한 줄 요약 → 누르면 아래에서 달력. 첫 탭 = 가는 날, 둘째 탭 = 오는 날
//  past = 다녀온 곳 기록: 오늘까지만, 위에서 연도를 골라 옛날 여행도 바로
import { useEffect, useRef, useState } from "react";
import { back, usePop } from "../lib/router";
import { nextWeekend } from "../lib/store";
import { Back, Chevron, X } from "../ui/bits";
import { useModal } from "../ui/Pane";
import "./recommend.css";

const pad = (n: number) => String(n).padStart(2, "0");
const fmt = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const WD = "일월화수목금토";
const THIS_YEAR = new Date().getFullYear();
const label = (s: string) => {
  const d = parse(s);
  return `${d.getFullYear() !== THIS_YEAR ? `${d.getFullYear()}.` : ""}${d.getMonth() + 1}.${d.getDate()}\u00a0(${WD[d.getDay()]})`;
};
/** 기간: 같은 해면 연도는 앞에만 */
const span = (a: string, b: string) => (a === b ? label(a) : `${label(a)}\u00a0– ${a.slice(0, 4) === b.slice(0, 4) ? label(b).replace(/^\d{4}\./, "") : label(b)}`);
const nightsOf = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 864e5);
const stay = (n: number) => (n <= 0 ? "당일" : `${n}박 ${n + 1}일`);
const addDays = (s: string, n: number) => { const d = parse(s); d.setDate(d.getDate() + n); return fmt(d); };
const FIRST_YEAR = 1990;

type Props = { value: [string, string]; onChange: (v: [string, string]) => void; past?: boolean; cell?: boolean }; // cell: 어디 갈까의 네 칸 가운데 하나

export default function DatePick({ value, onChange, past, cell }: Props) {
  const cal = usePop("dates");
  const n = nightsOf(value[0], value[1]);
  const text = n > 0 ? span(value[0], value[1]).replace(/\u00a0\(.\)/g, "").replace(/ 20(?=\d\d\.)/, " ") : label(value[0]);
  return (
    <>
      {cell ? <button type="button" onClick={cal.open} aria-label="날짜 바꾸기"><small>언제 · {stay(n)}</small><b>{text}</b></button> : <button type="button" className="dp-bar" onClick={cal.open} aria-label="날짜 바꾸기">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 3v4M16 3v4" />
        </svg>
        <b>{text}</b>
        <span className="dp-stay">{stay(n)}</span>
      </button>}
      {cal.on && <Calendar value={value} past={!!past} onDone={(v) => { onChange(v); back(); }} onClose={back} />}
    </>
  );
}

function Calendar({ value, past, onDone, onClose }: { value: [string, string]; past: boolean; onDone: (v: [string, string]) => void; onClose: () => void }) {
  const box = useModal<HTMLElement>(onClose);
  const [start, setStart] = useState<string>(value[0]);
  const [end, setEnd] = useState<string | null>(value[1] !== value[0] ? value[1] : null);
  const [year, setYear] = useState(() => Math.min(THIS_YEAR, parse(value[0]).getFullYear()));
  const [years, setYears] = useState(false); // 연도 목록 펼침
  const scroll = useRef<HTMLDivElement>(null);
  const today = fmt(new Date());
  const now = new Date();

  // 계획: 이번 달부터 12달 / 기록: 고른 해의 1월~12월 (올해는 이번 달까지)
  const months = past
    ? Array.from({ length: year === THIS_YEAR ? now.getMonth() + 1 : 12 }, (_, i) => new Date(year, i, 1))
    : Array.from({ length: 12 }, (_, i) => new Date(now.getFullYear(), now.getMonth() + i, 1));

  // 가는 날이 있는 달의 1일부터 보임 (없으면 기록의 올해는 맨 아래, 나머지는 맨 위)
  useEffect(() => {
    const box = scroll.current;
    if (!box) return;
    const el = box.querySelector<HTMLElement>(`[data-m="${start.slice(0, 7)}"]`);
    const picked = [...(el?.querySelectorAll<HTMLElement>(".edge") ?? [])].pop();
    // 작은 폰에서 고른 날이 아래로 숨으면 그 날이 보일 만큼 더 내림
    box.scrollTop = el ? Math.max(el.offsetTop, picked ? picked.offsetTop + picked.offsetHeight + 8 - box.clientHeight : 0) : past && year === THIS_YEAR ? box.scrollHeight : 0;
  }, [year, past, years]); // eslint-disable-line react-hooks/exhaustive-deps

  const tap = (d: string) => {
    if (end || d < start) { setStart(d); setEnd(null); return; } // 새로 고르기
    if (d === start) return;
    setEnd(d);
  };
  const quick = (v: [string, string]) => { setStart(v[0]); setEnd(v[1] !== v[0] ? v[1] : null); setYear(parse(v[0]).getFullYear()); };
  const w1 = nextWeekend();
  const w2 = w1.map((x) => addDays(x, 7)) as [string, string];
  const n = end ? nightsOf(start, end) : 0;

  return (
    <div className="ps-back" onClick={onClose}>
      <section ref={box} className="dp" role="dialog" aria-modal="true" aria-label="날짜 고르기" onClick={(e) => e.stopPropagation()}>
        <div className="dp-head">
          <h2>{past ? "언제 다녀왔어요?" : "언제 갈까요?"}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="닫기"><X /></button>
        </div>
        {past && (
          <div className="dp-year">
            <button type="button" className="icon-btn" disabled={year <= FIRST_YEAR} onClick={() => setYear(year - 1)} aria-label="이전 해"><Back size={20} /></button>
            <button type="button" className="dp-year-btn" aria-expanded={years} onClick={() => setYears(!years)}>
              {year}년 <span aria-hidden="true">▾</span>
            </button>
            <button type="button" className="icon-btn" disabled={year >= THIS_YEAR} onClick={() => setYear(year + 1)} aria-label="다음 해"><Chevron size={20} /></button>
          </div>
        )}
        {past && years && <YearWheel year={year} onPick={setYear} onDone={() => setYears(false)} />}
        {!(past && years) && (
          <>
            {!past && (
              <div className="dp-quick">
                <button type="button" aria-pressed={start === w1[0] && (end ?? start) === w1[1]} onClick={() => quick(w1)}>이번 주말</button>
                <button type="button" aria-pressed={start === w2[0] && (end ?? start) === w2[1]} onClick={() => quick(w2)}>다음 주말</button>
              </div>
            )}
            <div className="dp-week" aria-hidden="true">{[...WD].map((w) => <span key={w}>{w}</span>)}</div>
            <div className="dp-scroll" ref={scroll}>
              {months.map((m) => {
                const y = m.getFullYear(), mo = m.getMonth();
                const dim = new Date(y, mo + 1, 0).getDate();
                return (
                  <div key={`${y}-${mo}`} className="dp-month" data-m={`${y}-${pad(mo + 1)}`}>
                    <h3>{past ? `${mo + 1}월` : `${y}년 ${mo + 1}월`}</h3>
                    <div className="dp-grid">
                      {Array.from({ length: m.getDay() }, (_, i) => <span key={`b${i}`} />)}
                      {Array.from({ length: dim }, (_, i) => {
                        const d = `${y}-${pad(mo + 1)}-${pad(i + 1)}`;
                        const wd = (m.getDay() + i) % 7;
                        const off = past ? d > today : d < today;
                        const edge = d === start || d === end;
                        const mid = end && d > start && d < end;
                        const cls = [off && "past", wd === 0 && "sun", wd === 6 && "sat", edge && "edge", mid && "mid",
                          end && d === start && "from", end && d === end && "to"].filter(Boolean).join(" ");
                        return (
                          <button type="button" key={d} className={cls} disabled={off} onClick={() => tap(d)} aria-pressed={!!edge}>
                            {i + 1}
                            {d === start && <small>가는 날</small>}
                            {d === end && <small>오는 날</small>}
                            {d === today && !edge && <small>오늘</small>}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
        {!(past && years) && <div className="dp-foot">
          <p className="dp-sum" aria-live="polite">
            <b>{span(start, end ?? start)}</b>
            {end ? <span className="dp-stay">{stay(n)}</span> : <small>{past ? "자고 왔으면" : "자고 오면"} 오는 날도 눌러요</small>}
          </p>
          <button type="button" className="btn btn-primary" style={{ width: "100%" }} onClick={() => onDone([start, end ?? start])}>
            확인
          </button>
        </div>}
      </section>
    </div>
  );
}

/** 연도 룰렛: 위아래로 돌려서 가운데 줄이 고른 해 */
const ROW = 44;
function YearWheel({ year, onPick, onDone }: { year: number; onPick: (y: number) => void; onDone: () => void }) {
  const list = Array.from({ length: THIS_YEAR - FIRST_YEAR + 1 }, (_, i) => FIRST_YEAR + i);
  const box = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  const stop = useRef(0);
  const touched = useRef(false); // 처음 위치 맞추는 스크롤로는 닫지 않기
  const holding = useRef(false); // 손가락을 대고 있는 동안은 닫지 않기
  useEffect(() => {
    if (box.current) box.current.scrollTop = (year - FIRST_YEAR) * ROW;
    return () => { clearTimeout(timer.current); clearTimeout(stop.current); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const at = () => list[Math.max(0, Math.min(list.length - 1, Math.round((box.current?.scrollTop ?? 0) / ROW)))];
  const onScroll = () => {
    clearTimeout(timer.current); clearTimeout(stop.current);
    timer.current = window.setTimeout(() => onPick(at()), 80);
    // 손을 떼고 룰렛이 멈추면 그 해 달력으로
    if (touched.current && !holding.current) stop.current = window.setTimeout(() => { onPick(at()); onDone(); }, 600);
  };
  const touch = () => { touched.current = true; };
  const down = () => { touch(); holding.current = true; clearTimeout(stop.current); };
  const up = () => { holding.current = false; onScroll(); };
  return (
    <div className="dp-wheel-wrap">
      <div className="dp-wheel-box"><div className="dp-wheel" ref={box} onScroll={onScroll} onTouchStart={down} onTouchEnd={up} onTouchCancel={up} onWheel={touch} role="listbox" aria-label="연도">
        {list.map((y) => (
          <button type="button" key={y} role="option" aria-selected={y === year} className={y === year ? "on" : ""}
            onClick={() => { onPick(y); onDone(); }}>{y}년</button>
        ))}
      </div></div>
      <p className="dp-wheel-hint">돌려서 멈추면 그 해 달력이 나와요</p>
    </div>
  );
}
