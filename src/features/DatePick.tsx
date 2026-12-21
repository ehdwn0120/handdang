// 날짜 고르기 (숙박 앱 방식): 한 줄 요약 → 누르면 아래에서 달력. 첫 탭 = 가는 날, 둘째 탭 = 오는 날
import { useState } from "react";
import { nextWeekend } from "../lib/store";

const pad = (n: number) => String(n).padStart(2, "0");
const fmt = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const WD = "일월화수목금토";
const label = (s: string) => { const d = parse(s); return `${d.getMonth() + 1}.${d.getDate()} (${WD[d.getDay()]})`; };
const nightsOf = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 864e5);
const stay = (n: number) => (n <= 0 ? "당일" : `${n}박 ${n + 1}일`);

export default function DatePick({ value, onChange }: { value: [string, string]; onChange: (v: [string, string]) => void }) {
  const [open, setOpen] = useState(false);
  const n = nightsOf(value[0], value[1]);
  return (
    <>
      <button className="dp-bar" onClick={() => setOpen(true)} aria-label="날짜 바꾸기">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 3v4M16 3v4" />
        </svg>
        <b>{label(value[0])}{n > 0 && ` – ${label(value[1])}`}</b>
        <span className="dp-stay">{stay(n)}</span>
      </button>
      {open && <Calendar value={value} onDone={(v) => { onChange(v); setOpen(false); }} onClose={() => setOpen(false)} />}
    </>
  );
}

function Calendar({ value, onDone, onClose }: { value: [string, string]; onDone: (v: [string, string]) => void; onClose: () => void }) {
  const [start, setStart] = useState<string>(value[0]);
  const [end, setEnd] = useState<string | null>(value[1] !== value[0] ? value[1] : null);
  const today = fmt(new Date());
  const now = new Date();
  const months = Array.from({ length: 12 }, (_, i) => new Date(now.getFullYear(), now.getMonth() + i, 1));

  const tap = (d: string) => {
    if (end || d < start) { setStart(d); setEnd(null); return; } // 새로 고르기
    if (d === start) return;
    setEnd(d);
  };
  const quick = (v: [string, string]) => { setStart(v[0]); setEnd(v[1]); };
  const ws = nextWeekend();
  const nws = ws.map((x) => { const d = parse(x); d.setDate(d.getDate() + 7); return fmt(d); }) as [string, string];
  const n = end ? nightsOf(start, end) : 0;

  return (
    <div className="ps-back" onClick={onClose}>
      <section className="dp" role="dialog" aria-label="날짜 고르기" onClick={(e) => e.stopPropagation()}>
        <div className="dp-head">
          <h2>언제 갈까요?</h2>
          <button className="icon-btn" onClick={onClose} aria-label="닫기">✕</button>
        </div>
        <div className="dp-quick">
          <button aria-pressed={start === ws[0] && end === ws[1]} onClick={() => quick(ws)}>이번 주말</button>
          <button aria-pressed={start === nws[0] && end === nws[1]} onClick={() => quick(nws)}>다음 주말</button>
        </div>
        <div className="dp-week" aria-hidden="true">{[...WD].map((w) => <span key={w}>{w}</span>)}</div>
        <div className="dp-scroll">
          {months.map((m) => {
            const y = m.getFullYear(), mo = m.getMonth();
            const dim = new Date(y, mo + 1, 0).getDate();
            return (
              <div key={`${y}-${mo}`} className="dp-month">
                <h3>{y}년 {mo + 1}월</h3>
                <div className="dp-grid">
                  {Array.from({ length: m.getDay() }, (_, i) => <span key={`b${i}`} />)}
                  {Array.from({ length: dim }, (_, i) => {
                    const d = `${y}-${pad(mo + 1)}-${pad(i + 1)}`;
                    const wd = (m.getDay() + i) % 7;
                    const past = d < today;
                    const edge = d === start || d === end;
                    const mid = end && d > start && d < end;
                    const cls = [past && "past", wd === 0 && "sun", wd === 6 && "sat", edge && "edge", mid && "mid",
                      end && d === start && "from", end && d === end && "to"].filter(Boolean).join(" ");
                    return (
                      <button key={d} className={cls} disabled={past} onClick={() => tap(d)} aria-pressed={!!edge}>
                        {i + 1}
                        {d === start && <small>{end ? "가는 날" : "출발"}</small>}
                        {d === end && <small>오는 날</small>}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
        <div className="dp-foot">
          <button className="btn btn-primary" style={{ width: "100%" }} onClick={() => onDone([start, end ?? start])}>
            {end ? `${label(start)} – ${label(end)} · ${stay(n)} 선택` : `${label(start)} 당일로 선택`}
          </button>
        </div>
      </section>
    </div>
  );
}
