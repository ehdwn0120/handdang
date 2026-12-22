// 연말 결산: 그 해 여행을 숫자·처음 간 곳·월별 막대·사진으로. 공유용 이미지는 캔버스로 직접 그림
import { useEffect, useMemo, useState } from "react";
import type { TripFull } from "../data/repo";
import { db } from "../data/db";
import { fetchThumb } from "../sync/sync";
import { recapOf, type Recap } from "../lib/stats";
import { back, go, usePop } from "../lib/router";
import { Back, X } from "../ui/bits";
import { PhotoThumb } from "./photos/Photos";
import TripCard from "./trips/TripCard";
import "./extras.css";

export default function RecapPage({ year, trips }: { year: number; trips: TripFull[] }) {
  const r = useMemo(() => recapOf(trips, year), [trips, year]);
  const [img, setImg] = useState<{ url: string; file: File } | null>(null);
  const share = usePop("share");
  useEffect(() => () => { if (img) URL.revokeObjectURL(img.url); }, [img]);
  const [busy, setBusy] = useState(false);
  const max = Math.max(1, ...r.months);
  const make = async () => {
    setBusy(true);
    try {
      const blob = await drawRecap(r);
      setImg({ url: URL.createObjectURL(blob), file: new File([blob], `kimgane-${year}.png`, { type: "image/png" }) });
      share.open();
    } finally { setBusy(false); }
  };
  return (
    <main className="page paper recap-page" aria-label={`${year}년 결산`}>
      <div className="page-inner">
        <div className="page-bar">
          <button className="icon-btn" onClick={back} aria-label="뒤로"><Back /></button>
          <span className="recap-years">
            <button className="icon-btn" aria-label="이전 해" onClick={() => go({ recap: String(year - 1) }, { replace: true })}>‹</button>
            <b>{year}년 결산</b>
            <button className="icon-btn" aria-label="다음 해" disabled={year >= new Date().getFullYear()} onClick={() => go({ recap: String(year + 1) }, { replace: true })}>›</button>
          </span>
          <span style={{ width: 44 }} />
        </div>
        {r.trips.length === 0 ? (
          <div className="card empty"><p>{year}년엔 아직 기록이 없어요.</p></div>
        ) : (
          <>
            <div className="recap-tiles">
              <Tile n={r.trips.length} unit="번" label="여행" />
              <Tile n={r.days} unit="일" label="길 위에서 보낸 날" />
              <Tile n={r.newPlaces.length} unit="곳" label="처음 가 본 시군구" />
              <Tile n={r.countries.length} unit="곳" label="다녀온 나라" />
            </div>
            {r.top && r.top.n > 1 && <p className="card recap-line">가장 많이 간 곳 <b>{r.top.name}</b> · {r.top.n}번</p>}
            {r.newPlaces.length > 0 && (
              <section className="card recap-sec">
                <h3>처음 가 본 곳</h3>
                <div className="recap-chips">{r.newPlaces.map((n) => <span key={n} className="chip">{n}</span>)}</div>
              </section>
            )}
            <section className="card recap-sec">
              <h3>언제 많이 다녔을까</h3>
              <div className="recap-bars">
                {r.months.map((n, i) => (
                  <div key={i}><i style={{ height: `${(n / max) * 100}%` }} className={n ? "" : "zero"} /><span>{i + 1}</span></div>
                ))}
              </div>
            </section>
            {r.photos.length > 0 && (
              <div className="recap-photos">{r.photos.map((id) => <div key={id}><PhotoThumb id={id} /></div>)}</div>
            )}
            <button className="btn btn-primary recap-make" disabled={busy} onClick={make}>{busy ? "만드는 중…" : "이미지로 만들어 공유하기"}</button>
            <section className="card recap-sec" style={{ padding: "6px 14px" }}>
              {r.trips.map((t, i) => <TripCard key={t.id} trip={t} i={i} />)}
            </section>
          </>
        )}
      </div>
      {share.on && img && <ShareSheet img={img} onClose={back} />}
    </main>
  );
}

function Tile({ n, unit, label }: { n: number; unit: string; label: string }) {
  return <div className="card recap-tile"><b>{n}<small>{unit}</small></b><span>{label}</span></div>;
}

function ShareSheet({ img, onClose }: { img: { url: string; file: File }; onClose: () => void }) {
  const canShare = typeof navigator.canShare === "function" && navigator.canShare({ files: [img.file] });
  const save = () => {
    const a = document.createElement("a");
    a.href = img.url;
    a.download = img.file.name;
    a.click();
  };
  return (
    <div className="recap-share" role="dialog" aria-label="결산 이미지">
      <button className="icon-btn recap-close" onClick={onClose} aria-label="닫기"><X /></button>
      <img src={img.url} alt="결산 이미지" />
      <div className="recap-share-btns">
        {canShare && <button className="btn btn-primary" onClick={() => navigator.share({ files: [img.file] }).catch(() => {})}>공유하기</button>}
        <button className="btn" onClick={save}>사진으로 저장</button>
      </div>
    </div>
  );
}

// ───────── 공유 이미지 (1080×1350, 인스타·카톡 세로 비율) ─────────
const W = 1080, H = 1350, P = 72;
const C = { bg: "#ffffff", soft: "#f2f4f6", ink: "#191f28", ink2: "#6b7684", blue: "#3182f6", blueSoft: "#e8f3ff", seal: "#e5483a" };
const F = (w: number, px: number) => `${w} ${px}px Pretendard, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif`;

async function thumbBitmap(id: string): Promise<ImageBitmap | null> {
  const b = (await db.blobs.get(id))?.thumb ?? (await fetchThumb(id).catch(() => null));
  return b ? createImageBitmap(b).catch(() => null) : null;
}

function rr(x: CanvasRenderingContext2D, l: number, t: number, w: number, h: number, r: number) {
  x.beginPath();
  x.roundRect(l, t, w, h, r);
}

/** 글자를 폭에 맞춰 줄바꿈 (최대 줄 수 넘으면 "외 N곳") */
function wrapNames(x: CanvasRenderingContext2D, names: string[], width: number, lines: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (let i = 0; i < names.length; i++) {
    const next = cur ? `${cur} · ${names[i]}` : names[i];
    if (x.measureText(next).width <= width) { cur = next; continue; }
    if (out.length === lines - 1) { out.push(`${cur} 외 ${names.length - i}곳`); return out; }
    out.push(cur);
    cur = names[i];
  }
  if (cur) out.push(cur);
  return out;
}

export async function drawRecap(r: Recap): Promise<Blob> {
  await Promise.all([F(800, 100), F(700, 40), F(500, 30)].map((f) => document.fonts.load(f, "가0")));
  const photos = (await Promise.all(r.photos.map(thumbBitmap))).filter((b): b is ImageBitmap => !!b);
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const x = cv.getContext("2d")!;
  x.fillStyle = C.bg; x.fillRect(0, 0, W, H);
  x.textBaseline = "alphabetic";

  // 머리
  x.fillStyle = C.blue; x.font = F(700, 30); x.fillText("김가네 대동여지도", P, 112);
  x.fillStyle = C.ink; x.font = F(800, 116); x.fillText(`${r.year}년`, P - 4, 250);
  x.fillStyle = C.ink2; x.font = F(600, 44); x.fillText("우리 가족 여행 결산", P, 318);
  // 숫자 네 칸
  const tiles: [number, string, string][] = [
    [r.trips.length, "번", "여행"], [r.days, "일", "길 위에서 보낸 날"],
    [r.newPlaces.length, "곳", "처음 가 본 시군구"], [r.countries.length, "곳", "다녀온 나라"],
  ];
  const tw = (W - P * 2 - 24) / 2, th = 150;
  tiles.forEach(([n, u, l], i) => {
    const tx = P + (i % 2) * (tw + 24), ty = 370 + Math.floor(i / 2) * (th + 24);
    x.fillStyle = C.soft; rr(x, tx, ty, tw, th, 28); x.fill();
    x.fillStyle = C.blue; x.font = F(800, 72); x.fillText(String(n), tx + 36, ty + 86);
    const nw = x.measureText(String(n)).width;
    x.font = F(700, 34); x.fillText(u, tx + 44 + nw, ty + 86);
    x.fillStyle = C.ink2; x.font = F(500, 28); x.fillText(l, tx + 36, ty + 126);
  });

  // 처음 가 본 곳 / 가장 많이 간 곳
  let y = 370 + th * 2 + 24 + 70;
  x.font = F(700, 30); x.fillStyle = C.ink;
  if (r.top && r.top.n > 1) {
    x.fillText("가장 많이 간 곳", P, y);
    x.fillStyle = C.blue; x.fillText(`${r.top.name} · ${r.top.n}번`, P + 250, y);
    y += 58;
  }
  if (r.newPlaces.length) {
    x.fillStyle = C.ink; x.fillText("처음 가 본 곳", P, y);
    x.font = F(500, 30); x.fillStyle = C.ink2;
    for (const line of wrapNames(x, r.newPlaces, W - P * 2 - 250, 2)) { x.fillText(line, P + 250, y); y += 44; }
    y += 14;
  }

  // 월별 막대
  const n = photos.length, gap = 14, s = n ? Math.min(240, (W - P * 2 - gap * (n - 1)) / n) : 0;
  const barTop = y + 10, barH = Math.min(260, Math.max(100, H - 100 - (n ? s + 62 : 20) - 34 - barTop)), bw = (W - P * 2) / 12;
  const max = Math.max(1, ...r.months);
  r.months.forEach((n, i) => {
    const h = n ? Math.max(14, (n / max) * barH) : 6;
    x.fillStyle = n ? C.blue : C.soft;
    rr(x, P + i * bw + bw * 0.2, barTop + barH - h, bw * 0.6, h, 8); x.fill();
    x.fillStyle = C.ink2; x.font = F(500, 22); x.textAlign = "center";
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
  x.fillText("우리 가족만 보는 여행 지도", W / 2, H - 40);
  return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("이미지를 만들지 못했어요"))), "image/png"));
}
