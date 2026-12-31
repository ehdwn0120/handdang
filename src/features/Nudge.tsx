// 지도 아래 작은 카드 (알릴 것이 없으면 children = 퀘스트): 날짜 지난 계획 → "다녀오셨어요?" / 없으면 N년 전 오늘
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ask, toast } from "../lib/Dialog";
import { deleteTrip, markVisited, type TripFull } from "../data/repo";
import { GIFTS, catSrc } from "../lib/cats";
import { quests, useAdj } from "../lib/play";
import { isMine } from "../lib/marks";
import { duePlans, memoryOf } from "../lib/stats";
import { fmtRange, today } from "../lib/store";
import { back, go, useRoute } from "../lib/router";
import { X } from "../ui/bits";
import { Pane } from "../ui/Pane";
import { PhotoThumb } from "./photos/Photos";
import { TripCover } from "./trips/TripCard";
import { useTeamNews } from "./Team";
import { backupInfo, photoUsage, useMe } from "../sync/sync";
import { isApp } from "../lib/native";
import { canPush, pushNo, usePush } from "../sync/push";
import { turnOn } from "./PushPane";
import "./extras.css";

const KEY = "handdang-nudge";
/** 선물 카드를 눌러 고양이 고르기로 갈 때, 선물 칸부터 열리게 */
export const GIFT_OPEN = "handdang-gift-open";
type Seen = { gift?: number; memories?: string[]; team?: boolean; talk?: number; full?: string; stale?: string; plans?: Record<string, string> };
const load = (): Seen => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; } };

const FIRST = "handdang-first"; // 이 폰에서 처음 연 날. 첫날에는 알림을 묻지 않음
if (!localStorage.getItem(FIRST)) localStorage.setItem(FIRST, today());
let asked = false; // 답하지 않고 닫았으면 다음에 열 때 다시

/** 새 기록 알림을 켤지 한 번 물어보는 창 */
function AskPush() {
  const push = usePush(), many = useTeamNews().many, pop = useRoute().pop;
  const due = push.ready && !push.asked && many && canPush() && (isApp || Notification.permission !== "denied") && localStorage.getItem(FIRST) !== today();
  useEffect(() => { if (due && !asked && !pop) { asked = true; go({ pop: "ask-push" }); } }, [due, pop]);
  if (!due || pop !== "ask-push") return null;
  return (
    <Pane label="새 기록 알림" className="ask-push">
      <img src="./art/pose/n-sit.webp" alt="" width={120} height={120} />
      <h2>팀원이 기록을 남기면<br />알려 줄까?</h2>
      <p>설정에서 언제든 끌 수 있어</p>
      <div className="dlg-btns">
        <button className="btn btn-primary" onClick={() => { void turnOn(); back(); }}>응, 알려 줘</button>
        <button className="btn" onClick={() => { pushNo(); back(); }}>괜찮아</button>
      </div>
    </Pane>
  );
}

export default function Nudge(p: { trips: TripFull[]; children: ReactNode }) { return <><AskPush /><NudgeCard {...p} /></>; }

function NudgeCard({ trips, children }: { trips: TripFull[]; children: ReactNode }) {
  const [seen, setSeen] = useState(load);
  const save = (s: Seen) => { localStorage.setItem(KEY, JSON.stringify(s)); setSeen(s); };
  const t = today();
  const adj = useAdj(), stamps = useMemo(() => (adj ? quests(trips).best.length : 0), [trips, adj]);
  const team = useTeamNews(), admin = useMe((s) => !!s.me?.admin), [full, setFull] = useState(0), [stale, setStale] = useState(0);
  useEffect(() => { if (!admin) return;
    void photoUsage().then((u) => setFull(u?.all ?? 0));
    void backupInfo().then((b) => setStale(b ? Math.floor((Date.now() - Date.parse(b.ok_at ?? b.since)) / 864e5) : 0));
  }, [admin]);

  if (team.boss) return (
    <div className="nudge card" role="region" aria-label="새 팀장">
      <div className="nudge-cover nudge-cat"><img src="./art/pose/party.webp" alt="" /></div>
      <div className="nudge-body">
        <h4>이제 팀장이에요!</h4>
        <p className="nudge-cap">초대와 팀 관리를 할 수 있어요</p>
        <div className="nudge-btns">
          <button className="btn btn-primary btn-sm" onClick={team.bossOk}>알겠어요</button>
          <button className="btn btn-sm" onClick={() => { team.bossOk(); go({ tab: "settings", pop: "set-team" }); }}>팀 관리</button>
        </div>
      </div>
    </div>
  );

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

  // 앱 주인에게만: 밤마다 하는 백업이 이틀 넘게 멈추면 하루 한 번
  if (stale >= 2 && seen.stale !== t) return (
    <div className="nudge card" role="region" aria-label="글 백업">
      <div className="nudge-cover nudge-cat"><img src="./art/pose/boxed.webp" alt="" /></div>
      <div className="nudge-body">
        <h4>글 백업이 {stale}일째 멈췄어요</h4>
        <p className="nudge-cap">앱 주인에게만 보여요</p>
        <div className="nudge-btns"><button className="btn btn-primary btn-sm" onClick={() => { save({ ...seen, stale: t }); go({ tab: "settings", pop: "set-data" }); }}>확인하기</button></div>
      </div>
    </div>
  );

  // 앱 주인에게만: 모두의 사진이 7GB를 넘으면 하루 한 번 (9GB에서 새 사진이 멈춤)
  if (full >= 7 * 1024 ** 3 && seen.full !== t) return (
    <div className="nudge card" role="region" aria-label="사진 공간">
      <div className="nudge-cover nudge-cat"><img src="./art/pose/boxed.webp" alt="" /></div>
      <div className="nudge-body">
        <h4>사진 공간이 {(full / 1024 ** 3).toFixed(1)}GB 찼어요</h4>
        <p className="nudge-cap">9GB가 되면 새 사진이 멈춰요. 앱 주인에게만 보여요</p>
        <div className="nudge-btns"><button className="btn btn-primary btn-sm" onClick={() => { save({ ...seen, full: t }); go({ tab: "settings", pop: "set-data" }); }}>확인하기</button></div>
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
    const { trip, m } = news[0], ok = () => save({ ...seen, talk: m.createdAt }), who = m.author || "팀원";
    return (
      <div className="nudge card" role="region" aria-label="팀 소식">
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

  // 도장이 모여 새로 열린 선물 고양이
  const open = GIFTS.filter((g) => stamps >= g[0]);
  if (open.length > (seen.gift ?? 0)) {
    const n = open.length - (seen.gift ?? 0), [, id, name] = open.at(-1)!, ok = () => save({ ...seen, gift: open.length });
    return (
      <div className="nudge card" role="region" aria-label="선물 고양이">
        <button className="nudge-open" onClick={() => { ok(); sessionStorage.setItem(GIFT_OPEN, "1"); go({ tab: "land", pop: "land-cat" }); }}>
          <div className="nudge-cover nudge-cat"><img src={catSrc(id)} alt="" /></div>
          <div className="nudge-body"><h4>{n > 1 ? `선물 고양이 ${n}마리가 왔어!` : `${name} 선물!`}</h4><p className="nudge-cap">도장 {stamps}개 모았어!</p></div>
        </button>
        <button className="icon-btn nudge-x" aria-label="선물 카드 닫기" onClick={ok}><X size={18} /></button>
      </div>
    );
  }

  // 끈 추억은 올해 다시 안 나옴 (며칠 동안 같은 여행이 뜨므로 날짜가 아니라 여행으로 기억)
  const found = memoryOf(trips), key = found && `${found.trip.id}:${found.years}`;
  const mem = key && seen.memories?.includes(key) ? null : found;
  if (!mem) return !team.alone || seen.team ? children : (
    <div className="nudge card" role="region" aria-label="팀 초대">
      <button className="nudge-open" onClick={() => go({ pop: "team" })}>
        <div className="nudge-cover nudge-cat"><img src="./art/pose/pair.webp" alt="" /></div>
        <div className="nudge-body"><h4>팀원 초대하기</h4><p className="nudge-cap">같은 지도를 함께 칠해요</p></div>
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
      <button className="icon-btn nudge-x" aria-label="그만 보기" onClick={() => save({ ...seen, memories: [...(seen.memories ?? []), key!] })}><X size={18} /></button>
    </div>
  );
}

function Cover({ trip }: { trip: TripFull }) {
  const ph = trip.media.find((m) => m.kind === "photo");
  return <div className="nudge-cover">{ph ? <PhotoThumb id={ph.id} /> : <TripCover trip={trip} />}</div>;
}
