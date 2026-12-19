import type { TripFull } from "../../data/repo";
import { deleteTrip } from "../../data/repo";
import { fmtRange } from "../../lib/store";
import { go } from "../../lib/router";
import { regionCaption } from "../../geo/regions";
import { Back, Edit, Pin, Trash } from "../../ui/bits";
import YouTube from "./YouTube";
import MiniMap from "./MiniMap";

export default function TripDetail({ trip }: { trip: TripFull | undefined }) {
  if (!trip) return null;
  const videos = trip.media.filter((m) => m.kind === "youtube" && m.youtubeId);
  return (
    <article className="page paper" aria-label={trip.title}>
      <div className="page-inner">
        <div className="page-bar">
          <button className="icon-btn" onClick={() => history.back()} aria-label="뒤로"><Back /></button>
          <div style={{ display: "flex" }}>
            <button className="icon-btn" aria-label="수정" onClick={() => go({ edit: trip.id, trip: null }, { replace: true })}><Edit size={20} /></button>
            <button
              className="icon-btn"
              aria-label="삭제"
              onClick={async () => {
                if (!confirm(`'${trip.title}' 기록을 지울까요?`)) return;
                await deleteTrip(trip.id);
                history.back();
              }}
            ><Trash size={20} /></button>
          </div>
        </div>

        <h1 className="page-title">{trip.title}</h1>
        <div className="page-meta">
          <span>{fmtRange(trip.startDate, trip.endDate)}</span>
          {trip.author && <span className="who">{trip.author} 기록</span>}
        </div>
        {trip.tags.length > 0 && (
          <div className="tags" style={{ marginTop: 8 }}>{trip.tags.map((t) => <span className="tag" key={t}>#{t}</span>)}</div>
        )}

        {videos.length > 0 && (
          <>
            <div className="section-label">영상</div>
            {videos.map((v) => <YouTube key={v.id} id={v.youtubeId!} start={v.startSeconds} title={v.title} />)}
          </>
        )}

        {trip.memo && (
          <>
            <div className="section-label">메모</div>
            <p className="memo">{trip.memo}</p>
          </>
        )}

        <div className="section-label">다녀온 곳 {trip.places.length}</div>
        <MiniMap codes={trip.places.map((p) => p.regionCode)} />
        <div className="place-chips">
          {trip.places.map((p) => (
            <button key={p.id} className="chip" onClick={() => go({ trip: null, region: p.regionCode })}>
              <Pin size={14} /> {p.name} <span className="muted" style={{ fontSize: 11.5 }}>{regionCaption(p.regionCode)}</span>
            </button>
          ))}
        </div>
      </div>
    </article>
  );
}
