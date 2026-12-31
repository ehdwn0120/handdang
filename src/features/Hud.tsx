// 지도 위 게임판: 우리 땅 게이지(위) + 다음 퀘스트(아래)
import { useState, useMemo } from "react";
import type { TripFull, Visit } from "../data/repo";
import { childrenOf, getRegion, pathOf } from "../geo/regions";
import { abroadOf, firstVisits, landPct, totalSgg } from "../lib/stats";
import { go } from "../lib/router";
import { daysLeft, monthQuest, posesFor, questLand, quests, titleNow, titles, useAdj, weekLeft, weekQuest } from "../lib/play";
import { today, usePrefs } from "../lib/store";
import { useTeams } from "../sync/sync";
import { Back, Search } from "../ui/bits";
import { isLand } from "../geo/lands";
import { TeamPill } from "./Teams";
import "./game.css";

/** 지도 위 카드 하나: 위는 누구의 어떤 기록인지, 아래는 갈 곳 찾기. 국기는 세계로(두 손가락으로 줄여도), 진행은 우리 땅으로 */
export function MapCard({ region, visits, trips }: { region: string | null; visits: Map<string, Visit>; trips: TripFull[] }) {
  const code = region && pathOf(region)[0], name = code ? getRegion(code)?.name : "세계", ours = code === "KR", far = isLand(code), land = ours || far;
  const many = useTeams((s) => s.teams.length > 1), picked = usePrefs((s) => s.title), adj = useAdj();
  const subs = useMemo(() => (code && !ours ? childrenOf(code) : []), [code, ours]);
  const n = code ? visits.get(code)?.visits ?? 0 : abroadOf(visits).length;
  const got = useMemo(() => (ours ? firstVisits(trips).size : subs.filter((r) => visits.has(r.code)).length), [ours, subs, trips, visits]);
  const all = ours ? totalSgg() : subs.length, bar = ours || (far && !(n && !got)) || (got > 0 && all > 1); // 나라 이름만 적은 기록뿐이면 몇 번 갔는지
  const title = useMemo(() => {
    if (!land) return;
    const q = quests(trips), t = titles(q.best, q.done);
    return far ? t.filter((t) => t.id.startsWith(code!.toLowerCase()) && t.got >= t.need).at(-1) : titleNow(t, picked);
  }, [land, code, trips, picked, adj]);
  const Box = ours || (far && n) ? "button" : "div";
  return (
    <section className="hud card" aria-label={`${name} 지도`}>
      <div className="hud-top">
        {code ? <button className="hud-up" onClick={() => go({ region: null })} aria-label="세계 지도 보기"><Back size={18} /><span className={`hud-flag${ours ? " kr" : ""}`} style={{ backgroundImage: `url(flags/${code}.png)` }} /></button>
          : <img src="./art/nyangf.webp" alt="" width={48} height={48} />}
        <div className="hud-main">
          <div className="hud-row">
            {many && (land || !code) ? <TeamPill plain /> : <b>{name}</b>}
            {many && code && !land ? <TeamPill plain /> : title && <em className="hud-title">{title.name}</em>}
          </div>
          <Box className="hud-row hud-land" {...(Box === "button" ? { onClick: () => go({ tab: "land" }), "aria-label": `${name} ${all}곳 중 ${got}곳${ours ? `, ${landPct(got)}퍼센트` : ""}${title ? `, 칭호 ${title.name}` : ""}. 자세히 보기` } : {})}>
            {bar ? <><span className="gauge"><i style={{ width: `max(${got ? 14 : 0}px, ${ours ? landPct(got) : (got / all) * 100}%)` }} /></span><small>{got} / {all}곳</small></>
              : <small>{n ? (code ? `${n}번 다녀왔어요` : `해외 ${n}개 나라 다녀왔어요`) : code ? "아직 안 가 봤어요" : "해외는 아직이에요"}</small>}
          </Box>
        </div>
      </div>
      <div className="hud-acts">
        <button className="find" onClick={() => go({ pop: "find" })}><Search size={18} />지역 찾기</button>
        {land && <button className="where" onClick={() => go({ rec: true })}>어디 갈까?</button>}
      </div>
    </section>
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
export function Goal({ trips, land }: { trips: TripFull[]; land?: string }) {
  const adj = useAdj();
  // 이번 주, 이달 퀘스트를 깰 때까지는 그것부터
  const q = useMemo(() => { const open = quests(trips).open, far = land && open.find((x) => questLand(x) === land); if (far) return far; const w = weekQuest(trips), m = monthQuest(trips, today().slice(0, 7)); return w.got < w.need ? w : m.got < m.need ? m : open.find((x) => !questLand(x)); }, [trips, adj, land]);
  const month = q && "month" in q ? q.month : 0;
  const left = q ? q.need - q.got : 0;
  return (
    <button className="goal card" onClick={() => go({ tab: "land" })}>
      <img src={q ? posesFor([q])[0] : "./art/pose/c-sleep.webp"} alt="" width={46} height={46} />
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
