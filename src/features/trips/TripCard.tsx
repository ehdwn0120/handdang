import type { TripFull } from "../../data/repo";
import { getRegion } from "../../geo/regions";
import { pawsOf } from "../../lib/marks";
import { fmtRange, usePrefs } from "../../lib/store";
import { go } from "../../lib/router";
import { ytThumb } from "../../lib/youtube";
import { PhotoThumb } from "../photos/Photos";
import { LandThumb } from "../../ui/RegionShape";
import "./trips.css";

/** 사진 없는 기록의 그림: 영상 표지, 없으면 다녀온 지역 모양 */
export function TripCover({ trip }: { trip: TripFull }) {
  const yt = trip.media.find((m) => m.kind === "youtube" && m.youtubeId);
  return yt ? <div style={{ background: `url(${ytThumb(yt.youtubeId!, "mq")}) center / cover` }} /> : <LandThumb trip={trip} />;
}

/** 계획 꼬리표: D-3 / 오늘 / 지난 계획 */
function dday(d: string | null) {
  if (!d) return "계획";
  const n = Math.round((new Date(d + "T00:00").getTime() - new Date(new Date().toDateString()).getTime()) / 864e5);
  return n > 0 ? `D-${n}` : n === 0 ? "오늘" : "지난 계획";
}

export default function TripCard({ trip, i = 0 }: { trip: TripFull; i?: number }) {
  const me = usePrefs((s) => s.author);
  const yt = trip.media.filter((m) => m.kind === "youtube").length;
  const bl = trip.media.filter((m) => m.kind === "blog").length;
  const photos = trip.media.filter((m) => m.kind === "photo");
  const paws = pawsOf(trip.marks).length, says = trip.marks.filter((m) => m.kind === "say").length;
  const places = trip.places.map((p) => (p.poi ? p.name : getRegion(p.regionCode)?.name ?? p.name)).slice(0, 3).join(" · ") + (trip.places.length > 3 ? ` 외 ${trip.places.length - 3}` : "");
  return (
    <button className="trip-card" onClick={() => go({ trip: trip.id })}>
      <div className="polaroid" style={{ width: 64, height: 72, transform: `rotate(${i % 2 ? 2 : -2}deg)` }}>
        {photos.length ? <div><PhotoThumb id={photos[0].id} /></div> : <TripCover trip={trip} />}
      </div>
      <div className="trip-card-body">
        <h3>
          {trip.title} {trip.status === "draft" && <span className="who plan-chip">{dday(trip.startDate)}</span>} {trip.author && trip.author !== me && <span className="who">{trip.author}</span>}
        </h3>
        <p className="muted">{fmtRange(trip.startDate, trip.endDate)}{places && ` · ${places}`}</p>
        {(yt > 0 || bl > 0 || photos.length > 0 || trip.marks.length > 0) && (
          <p className="trip-card-media">{[yt && `▶ 영상 ${yt}`, bl && `블로그 ${bl}`, photos.length && `사진 ${photos.length}`, paws && `발도장 ${paws}`, says && `댓글 ${says}`].filter(Boolean).join(" · ")}</p>
        )}
      </div>
    </button>
  );
}
