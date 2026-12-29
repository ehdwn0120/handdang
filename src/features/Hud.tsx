// 지도 위 게임판: 우리 땅 게이지(위) + 다음 퀘스트(아래)
import { useState, useMemo } from "react";
import type { TripFull, Visit } from "../data/repo";
import { childrenOf, getRegion, pathOf } from "../geo/regions";
import { abroadOf, firstVisits, landPct, totalSgg } from "../lib/stats";
import { go } from "../lib/router";
import { daysLeft, isJapan, monthQuest, posesFor, quests, titleNow, titles, useAdj, weekLeft, weekQuest } from "../lib/play";
import { today, usePrefs } from "../lib/store";
import "./game.css";

export function LandGauge({ trips }: { trips: TripFull[] }) {
  const got = useMemo(() => firstVisits(trips).size, [trips]);
  const pct = landPct(got);
  const picked = usePrefs((s) => s.title), adj = useAdj();
  const title = useMemo(() => { const q = quests(trips); return titleNow(titles(q.best, q.done), picked); }, [trips, picked, adj]);
  return (
    <button className="hud card" onClick={() => go({ tab: "land" })} aria-label={`대한민국 ${pct}퍼센트, ${totalSgg()}곳 중 ${got}곳${title ? `, 칭호 ${title.name}` : ""}. 자세히 보기`}>
      <span className="hud-flag kr" style={{ backgroundImage: "url(flags/KR.png)" }} />
      <span className="hud-main">
        <span className="hud-row"><b>대한민국</b>{title && <em className="hud-title">{title.name}</em>}</span>
        <span className="hud-row"><span className="gauge"><i style={{ width: `max(${got ? 14 : 0}px, ${pct}%)` }} /></span><small>{got} / {totalSgg()}곳</small></span>
      </span>
    </button>
  );
}

/** 해외·세계를 볼 때: 그 나라 이름과 다녀온 곳 */
export function AbroadGauge({ region, visits, trips }: { region: string | null; visits: Map<string, Visit>; trips: TripFull[] }) {
  const code = region && pathOf(region)[0];
  const subs = useMemo(() => (code ? childrenOf(code) : []), [code]);
  const n = code ? visits.get(code)?.visits ?? 0 : abroadOf(visits).length;
  const got = subs.filter((r) => visits.has(r.code)).length;
  const jp = code === "JP", bar = (got > 0 || jp) && subs.length > 1;
  const title = useMemo(() => { if (!jp) return; const q = quests(trips); return titles(q.best, q.done).filter((t) => t.id.startsWith("jp") && t.got >= t.need).at(-1); }, [jp, trips]);
  const Box = jp && n ? "button" : "div";
  return (
    <Box className="hud card" {...(jp && n ? { onClick: () => go({ tab: "land" }), "aria-label": `일본 ${subs.length}곳 중 ${got}곳. 자세히 보기` } : {})}>
      {code ? <span className="hud-flag" style={{ backgroundImage: `url(flags/${code}.png)` }} /> : <img src="./art/nyangf.webp" alt="" width={48} height={48} />}
      <span className="hud-main">
        <span className="hud-row"><b>{code ? getRegion(code)?.name : "세계"}</b>{title && <em className="hud-title">{title.name}</em>}</span>
        {bar ? <span className="hud-row"><span className="gauge"><i style={{ width: `max(${got ? 14 : 0}px, ${(got / subs.length) * 100}%)` }} /></span><small>{got} / {subs.length}곳</small></span>
          : <small>{n ? (code ? `${n}번 다녀왔어요` : `해외 ${n}개 나라 다녀왔어요`) : code ? "아직 안 가 봤어요" : "해외는 아직이에요"}</small>}
      </span>
    </Box>
  );
}

/** 다녀온 나라 국기와 횟수. 누르면 그 나라 지도로 */
export const Flags = ({ list }: { list: { code: string; n: number }[] }) => list.map(({ code, n }) => {
  const name = getRegion(code)?.name;
  return (
    <button key={code} className="flag-btn" onClick={() => go({ tab: "map", region: code })} aria-label={`${name} ${n}번. 지도 보기`}>
      <i style={{ backgroundImage: `url(flags/${code}.png)` }}><b>{n}</b></i>{name}
    </button>
  );
});

/** 조금만 더 하면 되는 퀘스트 하나. 누르면 전부 보기 */
export function Goal({ trips, japan }: { trips: TripFull[]; japan?: boolean }) {
  const adj = useAdj();
  // 이번 주, 이달 퀘스트를 깰 때까지는 그것부터
  const q = useMemo(() => { const open = quests(trips).open, jp = japan && open.find(isJapan); if (jp) return jp; const w = weekQuest(trips), m = monthQuest(trips, today().slice(0, 7)); return w.got < w.need ? w : m.got < m.need ? m : open.find((x) => !isJapan(x)); }, [trips, adj, japan]);
  const month = q && "month" in q ? q.month : 0;
  const left = q ? q.need - q.got : 0;
  return (
    <button className="goal card" onClick={() => go({ tab: "land" })}>
      <img src={q ? posesFor([q])[0] : "./art/pose/c-sleep.webp"} alt="" width={54} height={54} />
      <span>
        <b>{q?.title ?? "퀘스트를 다 깼어!"}</b>
        <small>{q ? "kind" in q ? `${q.got}/${q.need} · ${weekLeft()} · 이번 주 퀘스트` : month ? `${q.got}/${q.need} · ${daysLeft()} · ${month}월 퀘스트` : `${left}${q.unit}만 더! 퀘스트 보기` : "이제 뭐 하고 놀지?"}</small>
      </span>
    </button>
  );
}

// 누르면 하는 말. 냥이는 신나고 들뜬 아이, 나비는 시크하지만 챙겨 주는 아이
const POKE = {
  nyang: ["으하하, 간지러워!", "짐 다 쌌어? 난 간식만 챙겼어!", "깃발은 내가 들 거야! 절대 안 뺏겨!", "바다 갈까? 산 갈까? 둘 다 갈까?!", "사진 찍을 땐 나도 꼭 불러!", "나비는 맨날 자. 우리 먼저 가자!"],
  nabi: ["야, 간지러워.", "왜. 할 말 있어?", "지도는 다 외웠어. 대충.", "창가 자리는 내 거야.", "냥이 말은 반만 믿어.", "한 번만 더 누르면… 뭐, 봐줄게."],
};

/** 고양이 한마디. 한 화면에 한 마리만. 누르면 다른 말을 하고, 할 말이 바뀌면 그 말부터 */
export function CatSay({ who, say }: { who: "nyang" | "nabi"; say: string }) {
  const [poke, setPoke] = useState({ say, n: 0 });
  const n = poke.say === say ? poke.n : 0, text = n ? POKE[who][(n - 1) % 6] : say;
  return (
    <button className="cat-say" onClick={() => setPoke({ say, n: n + 1 })}>
      <img src={`./art/${who}f.webp`} alt={who === "nabi" ? "나비" : "냥이"} width={56} height={56} /><p key={text} aria-live="polite">{text}</p>
    </button>
  );
}
