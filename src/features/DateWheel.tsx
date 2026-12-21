// 날짜 고르기: 슬롯머신처럼 돌리는 바퀴 3개 [월] [일] [기간] + 이번 주말/다음 주말 버튼
import { useEffect, useRef } from "react";
import { nextWeekend } from "../lib/store";

const ROW = 40;
const STAYS = ["당일", "1박 2일", "2박 3일", "3박 4일"];
const pad = (n: number) => String(n).padStart(2, "0");
const fmt = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const WD = "일월화수목금토";
const label = (s: string) => { const d = parse(s); return `${d.getMonth() + 1}.${d.getDate()}(${WD[d.getDay()]})`; };

function Wheel({ items, index, onPick, name }: { items: string[]; index: number; onPick: (i: number) => void; name: string }) {
  const el = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  useEffect(() => {
    const e = el.current;
    if (e && Math.round(e.scrollTop / ROW) !== index) e.scrollTo({ top: index * ROW, behavior: "smooth" });
  }, [index]);
  return (
    <div className="wheel" ref={el} role="listbox" aria-label={name}
      onScroll={() => {
        clearTimeout(timer.current);
        timer.current = window.setTimeout(() => {
          const i = Math.max(0, Math.min(items.length - 1, Math.round((el.current?.scrollTop ?? 0) / ROW)));
          if (i !== index) onPick(i);
        }, 120);
      }}>
      {items.map((t, i) => (
        <div key={t + i} role="option" aria-selected={i === index} className={i === index ? "on" : ""} onClick={() => onPick(i)}>{t}</div>
      ))}
    </div>
  );
}

export default function DateWheel({ value, onChange }: { value: [string, string]; onChange: (v: [string, string]) => void }) {
  const start = parse(value[0]);
  const nights = Math.max(0, Math.min(3, Math.round((parse(value[1]).getTime() - start.getTime()) / 864e5)));
  const now = new Date();
  const months = Array.from({ length: 12 }, (_, i) => new Date(now.getFullYear(), now.getMonth() + i, 1));
  const mi = Math.max(0, months.findIndex((m) => m.getFullYear() === start.getFullYear() && m.getMonth() === start.getMonth()));
  const dim = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
  const set = (y: number, m: number, d: number, n: number) => {
    const s = new Date(y, m, Math.min(d, new Date(y, m + 1, 0).getDate()));
    const e = new Date(s); e.setDate(s.getDate() + n);
    onChange([fmt(s), fmt(e)]);
  };
  const ws = nextWeekend();
  const nws = ws.map((x) => { const d = parse(x); d.setDate(d.getDate() + 7); return fmt(d); }) as [string, string];
  return (
    <div className="dw">
      <div className="dw-quick">
        <button aria-pressed={value[0] === ws[0] && value[1] === ws[1]} onClick={() => onChange(ws)}>이번 주말</button>
        <button aria-pressed={value[0] === nws[0] && value[1] === nws[1]} onClick={() => onChange(nws)}>다음 주말</button>
        <span className="dw-sum">{label(value[0])}{nights ? ` – ${label(value[1])}` : ""}</span>
      </div>
      <div className="dw-wheels">
        <Wheel name="월" items={months.map((m) => `${m.getMonth() + 1}월`)} index={mi}
          onPick={(i) => set(months[i].getFullYear(), months[i].getMonth(), start.getDate(), nights)} />
        <Wheel name="일" items={Array.from({ length: dim }, (_, i) => `${i + 1}일 ${WD[new Date(start.getFullYear(), start.getMonth(), i + 1).getDay()]}`)} index={start.getDate() - 1}
          onPick={(i) => set(start.getFullYear(), start.getMonth(), i + 1, nights)} />
        <Wheel name="기간" items={STAYS} index={nights} onPick={(i) => set(start.getFullYear(), start.getMonth(), start.getDate(), i)} />
        <div className="dw-band" aria-hidden />
      </div>
    </div>
  );
}
