// 지도 위 작은 카드: 날짜 지난 계획 → "다녀오셨어요?" / 없으면 N년 전 오늘
import { useState } from "react";
import { ask, toast } from "../lib/Dialog";
import { deleteTrip, markVisited, type TripFull } from "../data/repo";
import { isMine } from "../lib/marks";
import { duePlans, memoryOf } from "../lib/stats";
import { fmtRange, today } from "../lib/store";
import { go } from "../lib/router";
import { X } from "../ui/bits";
import { PhotoThumb } from "./photos/Photos";
import { TripCover } from "./trips/TripCard";
import { useTeamNews } from "./Team";
import { canPush, pushNo, usePush } from "../sync/push";
import { turnOn } from "./PushPane";
import "./extras.css";

const KEY = "handdang-nudge";
type Seen = { memory?: string; team?: boolean; talk?: number; plans?: Record<string, string> };
const load = (): Seen => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; } };

export default function Nudge({ trips }: { trips: TripFull[] }) {
  const [seen, setSeen] = useState(load);
  const save = (s: Seen) => { localStorage.setItem(KEY, JSON.stringify(s)); setSeen(s); };
  const t = today();
  const team = useTeamNews(), push = usePush();

  if (team.joined.length) return (
    <div className="nudge card" role="region" aria-label="새 팀원">
      <div className="nudge-cover nudge-cat"><img src="./art/pose/party.webp" alt="" /></div>
      <div className="nudge-body">
        <h4>{team.joined.map((n) => n.name).join(", ")} 님이 들어왔어요!</h4>
        <p className="nudge-cap">새 팀원</p>
        <div className="nudge-btns">
          <button className="btn btn-primary btn-sm" onClick={team.ok}>반가워요</button>
          {team.owner && <button className="btn btn-sm nudge-no" onClick={() => { team.ok(); go({ tab: "settings" }); }}>모르는 사람이에요</button>}
        </div>
      </div>
    </div>
  );

  // 새 기록 알림은 한 번만 물어봄
  if (push.ready && !push.asked && team.many && canPush() && Notification.permission !== "denied") return (
    <div className="nudge card" role="region" aria-label="새 기록 알림">
      <div className="nudge-cover nudge-cat"><img src="./art/pose/n-sit.webp" alt="" /></div>
      <div className="nudge-body">
        <h4>가족이 기록을 남기면 알려 줄까?</h4>
        <p className="nudge-cap">설정에서 언제든 끌 수 있어</p>
        <div className="nudge-btns">
          <button className="btn btn-primary btn-sm" onClick={() => void turnOn()}>응, 알려 줘</button>
          <button className="btn btn-sm" onClick={pushNo}>괜찮아</button>
        </div>
      </div>
    </div>
  );

  const plan = duePlans(trips).find((p) => seen.plans?.[p.id] !== t);
  if (plan) {
    const later = () => save({ ...seen, plans: { ...seen.plans, [plan.id]: t } });
    return (
      <div className="nudge card" role="region" aria-label="지난 계획">
        <Cover trip={plan} />
        <div className="nudge-body">
          <h4>{plan.title} 다녀오셨어요?</h4>
          <p className="nudge-cap">{fmtRange(plan.startDate, plan.endDate)} 계획</p>
          <div className="nudge-btns">
            <button className="btn btn-primary btn-sm" onClick={async () => { await markVisited(plan.id); go({ edit: plan.id }); }}>기록으로 남기기</button>
            <button className="btn btn-sm" onClick={later}>다음에</button>
            <button className="btn btn-sm nudge-no" onClick={async () => { if (await ask({ title: `'${plan.title}' 계획을 지울까요?`, ok: "지우기", danger: true })) void deleteTrip(plan.id).then(() => toast("지웠어요. 30일 안에 되살릴 수 있어요")); }}>안 갔어요</button>
          </div>
        </div>
      </div>
    );
  }

  // 다른 가족이 남긴 가장 새 발도장·댓글. 이 카드를 처음 보는 폰은 사흘 안의 것만
  const since = seen.talk ?? Date.now() - 3 * 864e5;
  const news = trips.flatMap((trip) => trip.marks.filter((m) => !isMine(m) && m.createdAt > since).map((m) => ({ trip, m }))).sort((a, b) => b.m.createdAt - a.m.createdAt);
  if (news[0]) {
    const { trip, m } = news[0], ok = () => save({ ...seen, talk: m.createdAt }), who = m.author || "가족";
    return (
      <div className="nudge card" role="region" aria-label="가족 소식">
        <button className="nudge-open" onClick={() => { ok(); go({ trip: trip.id }); }}>
          <Cover trip={trip} />
          <div className="nudge-body">
            <h4>{m.kind === "say" ? `${who}: ${m.body}` : `${who} 님이 발도장을 찍었어요`}</h4>
            <p className="nudge-cap">{trip.title}{news.length > 1 && ` · 새 소식 ${news.length}개`}</p>
          </div>
        </button>
        <button className="icon-btn nudge-x" aria-label="소식 닫기" onClick={ok}><X size={18} /></button>
      </div>
    );
  }

  const mem = seen.memory === t ? null : memoryOf(trips);
  if (!mem) return !team.alone || seen.team ? null : (
    <div className="nudge card" role="region" aria-label="팀 초대">
      <button className="nudge-open" onClick={() => go({ pop: "team" })}>
        <div className="nudge-cover nudge-cat"><img src="./art/pose/pair.webp" alt="" /></div>
        <div className="nudge-body"><h4>같이 칠할 사람 초대하기</h4><p className="nudge-cap">같은 지도를 함께 칠해요</p></div>
      </button>
      <button className="icon-btn nudge-x" aria-label="그만 보기" onClick={() => save({ ...seen, team: true })}><X size={18} /></button>
    </div>
  );
  return (
    <div className="nudge card" role="region" aria-label="지난 추억">
      <button className="nudge-open" onClick={() => go({ trip: mem.trip.id })}>
        <Cover trip={mem.trip} />
        <div className="nudge-body">
          <h4>{mem.trip.title}</h4>
          <p className="nudge-cap">{mem.years}년 전 {mem.exact ? "오늘" : "이맘때"} · {fmtRange(mem.trip.startDate, mem.trip.endDate)}</p>
        </div>
      </button>
      <button className="icon-btn nudge-x" aria-label="오늘은 그만 보기" onClick={() => save({ ...seen, memory: t })}><X size={18} /></button>
    </div>
  );
}

function Cover({ trip }: { trip: TripFull }) {
  const ph = trip.media.find((m) => m.kind === "photo");
  return <div className="nudge-cover">{ph ? <PhotoThumb id={ph.id} /> : <TripCover trip={trip} />}</div>;
}
