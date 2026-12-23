// 지도 위 작은 카드: 날짜 지난 계획 → "다녀오셨어요?" / 없으면 N년 전 오늘
import { useState } from "react";
import { ask } from "../lib/Dialog";
import { deleteTrip, markVisited, type TripFull } from "../data/repo";
import { duePlans, memoryOf } from "../lib/stats";
import { fmtRange, today } from "../lib/store";
import { go } from "../lib/router";
import { X } from "../ui/bits";
import { PhotoThumb } from "./photos/Photos";
import { coverOf } from "./trips/TripCard";
import "./extras.css";

const KEY = "handdang-nudge";
type Seen = { memory?: string; plans?: Record<string, string> };
const load = (): Seen => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; } };

export default function Nudge({ trips }: { trips: TripFull[] }) {
  const [seen, setSeen] = useState(load);
  const save = (s: Seen) => { localStorage.setItem(KEY, JSON.stringify(s)); setSeen(s); };
  const t = today();

  const plan = duePlans(trips).find((p) => seen.plans?.[p.id] !== t);
  if (plan) {
    const later = () => save({ ...seen, plans: { ...seen.plans, [plan.id]: t } });
    return (
      <div className="nudge card" role="region" aria-label="지난 계획">
        <Cover trip={plan} />
        <div className="nudge-body">
          <p className="nudge-cap">{fmtRange(plan.startDate, plan.endDate)} 계획</p>
          <h4>{plan.title} 다녀오셨어요?</h4>
          <div className="nudge-btns">
            <button className="btn btn-primary btn-sm" onClick={async () => { await markVisited(plan.id); go({ edit: plan.id }); }}>기록으로 남기기</button>
            <button className="btn btn-sm" onClick={later}>다음에</button>
            <button className="btn btn-sm nudge-no" onClick={async () => { if (await ask({ title: `'${plan.title}' 계획을 지울까요?`, ok: "지우기", danger: true })) void deleteTrip(plan.id); }}>안 갔어요</button>
          </div>
        </div>
      </div>
    );
  }

  const mem = seen.memory === t ? null : memoryOf(trips);
  if (!mem) return null;
  return (
    <div className="nudge card" role="region" aria-label="지난 추억">
      <button className="nudge-open" onClick={() => go({ trip: mem.trip.id })}>
        <Cover trip={mem.trip} />
        <div className="nudge-body">
          <p className="nudge-cap">📷 {mem.years}년 전 {mem.exact ? "오늘" : "이맘때"}</p>
          <h4>{mem.trip.title}</h4>
          <p className="muted">{fmtRange(mem.trip.startDate, mem.trip.endDate)}</p>
        </div>
      </button>
      <button className="icon-btn nudge-x" aria-label="오늘은 그만 보기" onClick={() => save({ ...seen, memory: t })}><X size={18} /></button>
    </div>
  );
}

function Cover({ trip }: { trip: TripFull }) {
  const ph = trip.media.find((m) => m.kind === "photo");
  return <div className="nudge-cover">{ph ? <PhotoThumb id={ph.id} /> : <div style={{ background: `${coverOf(trip)} center / cover` }} />}</div>;
}
