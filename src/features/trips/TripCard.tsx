import type { TripFull } from "../../data/repo";
import { fmtRange } from "../../lib/store";
import { go } from "../../lib/router";
import { ytThumb } from "../../lib/youtube";
import { PhotoThumb } from "../photos/Photos";
import "./trips.css";

const PATTERNS = [
  "linear-gradient(135deg,#c9f1e2,#7fd9bd)",
  "linear-gradient(135deg,#cfe8f8,#9fcbe6)",
  "linear-gradient(135deg,#ffd9d2,#ff9f92)",
  "linear-gradient(135deg,#eef4f5,#cfe0e4)",
];

export function coverOf(t: TripFull): string {
  const yt = t.media.find((m) => m.kind === "youtube" && m.youtubeId);
  if (yt) return `url(${ytThumb(yt.youtubeId!, "mq")})`;
  const h = [...t.id].reduce((a, c) => a + c.charCodeAt(0), 0);
  return PATTERNS[h % PATTERNS.length];
}

/** 계획 꼬리표: D-3 / 오늘 / 지난 계획 */
function dday(d: string | null) {
  if (!d) return "계획";
  const n = Math.round((new Date(d + "T00:00").getTime() - new Date(new Date().toDateString()).getTime()) / 864e5);
  return n > 0 ? `D-${n}` : n === 0 ? "오늘" : "지난 계획";
}

export default function TripCard({ trip, i = 0 }: { trip: TripFull; i?: number }) {
  const yt = trip.media.filter((m) => m.kind === "youtube").length;
  const bl = trip.media.filter((m) => m.kind === "blog").length;
  const photos = trip.media.filter((m) => m.kind === "photo");
  const places = trip.places.map((p) => p.name).slice(0, 3).join(" · ") + (trip.places.length > 3 ? ` 외 ${trip.places.length - 3}` : "");
  return (
    <button className="trip-card" onClick={() => go({ trip: trip.id })}>
      <div className="polaroid" style={{ width: 64, height: 72, transform: `rotate(${i % 2 ? 2 : -2}deg)` }}>
        {photos.length ? <div><PhotoThumb id={photos[0].id} /></div> : <div style={{ background: `${coverOf(trip)} center / cover` }} />}
      </div>
      <div className="trip-card-body">
        <h4>
          {trip.title} {trip.status === "draft" && <span className="who plan-chip">{dday(trip.startDate)}</span>} {trip.author && <span className="who">{trip.author}</span>}
        </h4>
        <p className="muted">{fmtRange(trip.startDate, trip.endDate)}{places && ` · ${places}`}</p>
        {(yt > 0 || bl > 0 || photos.length > 0) && (
          <p className="trip-card-media">{[yt && `▶ 영상 ${yt}`, bl && `블로그 ${bl}`, photos.length && `사진 ${photos.length}`].filter(Boolean).join(" · ")}</p>
        )}
      </div>
    </button>
  );
}
