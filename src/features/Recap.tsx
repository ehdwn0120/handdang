// 연말 결산: 그 해 여행을 숫자·처음 간 곳·월별 막대·사진으로. 공유용 이미지는 캔버스로 직접 그림
import { useMemo } from "react";
import type { TripFull } from "../data/repo";
import { db } from "../data/db";
import { fetchThumb } from "../sync/sync";
import { recapOf, type Been, type Recap } from "../lib/stats";
import { go, usePop } from "../lib/router";
import { Back, Chevron, PageBar } from "../ui/bits";
import { Pane } from "../ui/Pane";
import { PhotoThumb } from "./photos/Photos";
import TripCard from "./trips/TripCard";
import { F, H, P, paper, rr, toPng, useShare, W } from "./Share";
import "./extras.css";

export default function RecapPage({ year, trips }: { year: number; trips: TripFull[] }) {
  const r = useMemo(() => recapOf(trips, year), [trips, year]);
  const home = usePop("been-home"), abroad = usePop("been-abroad"), open = { home: home.open, abroad: abroad.open };
  const { make, busy, sheet } = useShare();
  const max = Math.max(1, ...r.months);
  return (
    <main className="page recap-page" aria-label={`${year}년 결산`}>
      <div className="page-inner">
        <PageBar title={
          <span className="recap-years">
            <button className="icon-btn" aria-label="이전 해" onClick={() => go({ recap: String(year - 1) }, { replace: true })}><Back size={18} /></button>
            <b>{year}년 결산</b>
            <button className="icon-btn" aria-label="다음 해" disabled={year >= new Date().getFullYear()} onClick={() => go({ recap: String(year + 1) }, { replace: true })}><Chevron size={18} /></button>
          </span>
        } />
        {r.trips.length === 0 ? (
          <div className="card empty"><p>{year}년엔 아직 기록이 없어요.</p></div>
        ) : (
          <>
            <div className="recap-tiles">
              {tilesOf(r).map(([n, unit, label, to]) => <Tile key={label} n={n} unit={unit} label={label} onClick={to && open[to]} />)}
            </div>
            {r.top && <p className="card recap-line">가장 많이 간 곳 <b>{r.top.name}</b> · {r.top.n}번</p>}
            {namesOf(r).map(([title, xs, to]) => <Names key={title} title={title} names={xs} onClick={to && open[to]} />)}
            <section className="card recap-sec">
              <h3 aria-level={2}>언제 많이 다녔을까</h3>
              <div className="recap-bars">
                {r.months.map((n, i) => (
                  <div key={i}>{n > 0 && <b>{n}일</b>}<i style={{ height: (n / max) * 72 }} className={n ? "" : "zero"} /><span>{i + 1}</span></div>
                ))}
              </div>
            </section>
            {r.photos.length > 0 && (
              <div className={`recap-photos n${r.photos.length}`}>{r.photos.map((id) => <div key={id}><PhotoThumb id={id} /></div>)}</div>
            )}
            <button className="btn btn-primary recap-make" disabled={busy} onClick={() => void make(() => drawRecap(r), `handdang-${year}`, "결산 이미지")}>{busy ? "만드는 중…" : "이미지로 만들어 공유하기"}</button>
            <section className="card recap-sec" style={{ padding: "14px 14px 6px" }}>
              <h3 aria-level={2}>기록 <small>{r.trips.length}</small></h3>
              {r.trips.map((t, i) => <TripCard key={t.id} trip={t} i={i} />)}
            </section>
          </>
        )}
      </div>
      {sheet}
      {home.on && <BeenPane title="국내에서 다녀온 곳" list={r.home} />}
      {abroad.on && <BeenPane title="해외에서 다녀온 곳" list={r.countries} pass />}
    </main>
  );
}

/** 국내·해외 칸을 누르면 어디를 언제 다녀왔는지. 기록을 누르면 그 기록으로 */
const BeenPane = ({ title, list, pass }: { title: string; list: Been[]; pass?: boolean }) => (
  <Pane title={title}>
    {pass && <button className="btn been-pass" onClick={() => go({ recap: "pass", pop: null })}>여권에서 도장 보기</button>}
    {list.map((b) => (
      <section key={b.name} className="been">
        <h3>{b.name}{b.subs.length > 0 && <small>{b.subs.join(" · ")}</small>}</h3>
        {b.trips.map((t, i) => <TripCard key={t.id} trip={t} i={i} />)}
      </section>
    ))}
  </Pane>
);

type To = "home" | "abroad";
/** 화면과 공유 이미지가 같이 씀. 0인 칸은 뺌 */
const tilesOf = (r: Recap) => ([
  [r.outings, "번", r.away && r.away < r.outings ? `여행 · 국내 ${r.outings - r.away}, 해외 ${r.away}` : "여행"], [r.days, "일", "길 위에서 보낸 날"],
  [r.home.length, "곳", "국내 시군구", "home"], [r.countries.length, "곳", "해외 나라", "abroad"],
] as [number, string, string, To?][]).filter(([n]) => n > 0);
/** 이름을 늘어놓는 줄도 같이 씀 */
const namesOf = (r: Recap) => ([["국내에서 간 곳", r.home.map((b) => b.name), "home"], ["해외에서 간 나라", r.countries.map((b) => b.name), "abroad"], ["처음 가 본 곳", r.newPlaces]] as [string, string[], To?][]).filter(([, xs]) => xs.length);

function Names({ title, names, onClick }: { title: string; names: string[]; onClick?: () => void }) {
  const Box = onClick ? "button" : "section";
  return (
    <Box className="card recap-sec" onClick={onClick}>
      <span className="recap-h">{title} <small>{names.length}</small>{onClick && <Chevron size={18} />}</span>
      <span className="recap-chips">{names.map((n) => <span key={n} className="chip">{n}</span>)}</span>
    </Box>
  );
}

function Tile({ n, unit, label, onClick }: { n: number; unit: string; label: string; onClick?: () => void }) {
  const Box = onClick ? "button" : "div";
  return <Box className="card recap-tile" onClick={onClick}><b>{n}<small>{unit}</small></b><span>{label}</span>{onClick && <Chevron size={18} />}</Box>;
}

// ───────── 공유 이미지 (1080×1350, 인스타·카톡 세로 비율) ─────────
const C = { bg: "#fbfdfd", soft: "#dcf4ec", ink: "#2b3a4a", ink2: "#66707d", blue: "#1d7561" };

async function thumbBitmap(id: string): Promise<ImageBitmap | null> {
  const b = (await db.blobs.get(id))?.thumb ?? (await fetchThumb(id).catch(() => null));
  return b ? createImageBitmap(b).catch(() => null) : null;
}

/** 글자를 폭에 맞춰 줄바꿈 (최대 줄 수 넘으면 "외 N곳") */
function wrapNames(x: CanvasRenderingContext2D, names: string[], width: number, lines: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (let i = 0; i < names.length; i++) {
    const next = cur ? `${cur} · ${names[i]}` : names[i], left = names.length - i - 1;
    const more = out.length === lines - 1 && left ? ` 외 ${left}곳` : ""; // 마지막 줄은 "외 N곳" 자리까지
    if (!cur || x.measureText(next + more).width <= width) { cur = next; continue; }
    if (out.length === lines - 1) { out.push(`${cur} 외 ${left + 1}곳`); return out; }
    out.push(cur);
    cur = names[i];
  }
  if (cur) out.push(cur);
  return out;
}

async function drawRecap(r: Recap): Promise<Blob> {
  await Promise.all([F(800, 100), F(700, 40), F(500, 30)].map((f) => document.fonts.load(f, "가0")));
  const photos = (await Promise.all(r.photos.map(thumbBitmap))).filter((b): b is ImageBitmap => !!b);
  const [cv, x] = paper();
  const st = getComputedStyle(document.documentElement); // 고른 색 테마로
  C.blue = st.getPropertyValue("--deep").trim(); C.soft = st.getPropertyValue("--mist").trim();
  x.fillStyle = C.bg; x.fillRect(0, 0, W, H);
  x.textBaseline = "alphabetic";

  // 머리
  x.fillStyle = C.blue; x.font = F(700, 30); x.fillText("한땅한땅", P, 112);
  x.fillStyle = C.ink; x.font = F(800, 100); x.fillText(`${r.year}년`, P - 4, 220);
  x.fillStyle = C.ink2; x.font = F(600, 44); x.fillText("우리 팀 여행 결산", P, 284);
  // 숫자 네 칸
  const tiles = tilesOf(r), tw = (W - P * 2 - 24) / 2, th = 132;
  tiles.forEach(([n, u, l], i) => {
    const tx = P + (i % 2) * (tw + 24), wide = i === tiles.length - 1 && i % 2 === 0, ty = 320 + Math.floor(i / 2) * (th + 24);
    x.fillStyle = C.soft; rr(x, tx, ty, wide ? tw * 2 + 24 : tw, th, 28); x.fill();
    x.fillStyle = C.blue; x.font = F(800, 72); x.fillText(String(n), tx + 36, ty + 74);
    const nw = x.measureText(String(n)).width;
    x.font = F(700, 34); x.fillText(u, tx + 44 + nw, ty + 74);
    x.fillStyle = C.ink2; x.font = F(500, 28); x.fillText(l, tx + 36, ty + 114);
  });

  // 가장 많이 간 곳과 이름들 (모두 네 줄까지)
  let y = 320 + Math.ceil(tiles.length / 2) * (th + 24) + 38;
  const row = (title: string, names: string[], lines: number) => {
    x.font = F(700, 30); x.fillStyle = C.ink; x.fillText(title, P, y);
    x.font = F(500, 30); x.fillStyle = C.ink2;
    for (const line of wrapNames(x, names, W - P * 2 - 250, lines)) { x.fillText(line, P + 250, y); y += 42; }
    y += 10;
  };
  if (r.top) row("가장 많이 간 곳", [`${r.top.name} ${r.top.n}번`], 1);
  const names = namesOf(r);
  names.forEach(([title, xs], i) => row(title, xs, i === names.length - 1 && names.length + +!!r.top < 4 ? 2 : 1));

  // 월별 막대
  const n = photos.length, gap = 14, s = n ? Math.min(240, (W - P * 2 - gap * (n - 1)) / n) : 0;
  const barTop = y + 24, barH = Math.min(260, Math.max(100, H - 100 - (n ? s + 62 : 20) - 34 - barTop)), bw = (W - P * 2) / 12;
  const max = Math.max(1, ...r.months);
  r.months.forEach((n, i) => {
    const h = n ? Math.max(14, (n / max) * barH) : 6;
    x.fillStyle = n ? C.blue : C.soft;
    rr(x, P + i * bw + bw * 0.2, barTop + barH - h, bw * 0.6, h, 8); x.fill();
    x.textAlign = "center";
    if (n) { x.font = F(700, 22); x.fillText(`${n}일`, P + i * bw + bw / 2, barTop + barH - h - 10); }
    x.fillStyle = C.ink2; x.font = F(500, 22);
    x.fillText(`${i + 1}월`, P + i * bw + bw / 2, barTop + barH + 34);
    x.textAlign = "left";
  });

  // 사진 (최대 6장, 한 줄)
  if (photos.length) {
    const py = barTop + barH + 62, px0 = (W - (s * n + gap * (n - 1))) / 2;
    photos.forEach((b, i) => {
      const px = px0 + i * (s + gap), k = Math.min(b.width, b.height);
      x.save(); rr(x, px, py, s, s, 20); x.clip();
      x.drawImage(b, (b.width - k) / 2, (b.height - k) / 2, k, k, px, py, s, s);
      x.restore();
    });
  }

  x.fillStyle = C.ink2; x.font = F(500, 24); x.textAlign = "center";
  x.fillText("우리 팀만 보는 여행 지도", W / 2, H - 40);
  return toPng(cv);
}
