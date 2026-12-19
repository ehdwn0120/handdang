import type { TripFull } from "../../data/repo";
import { deleteTrip } from "../../data/repo";
import { fmtRange } from "../../lib/store";
import { go } from "../../lib/router";
import { regionCaption } from "../../geo/regions";
import { Back, Edit, Pin, Trash } from "../../ui/bits";
import YouTube from "./YouTube";
import MiniMap from "./MiniMap";
import { getRegion } from "../../geo/regions";
import { mapLinks } from "../../lib/poi";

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
        <MiniMap codes={trip.places.map((p) => p.regionCode)} pins={trip.places.filter((p) => p.lat != null).map((p) => ({ lng: p.lng!, lat: p.lat!, name: p.name }))} />
        {trip.places.filter((p) => p.poi).map((p) => (
          <div key={p.id} className="poi-card">
            <div className="poi-card-top">
              <Pin size={18} />
              <div style={{ minWidth: 0 }}>
                <b>{p.name}</b>
                <p className="muted">{[p.poi!.category, getRegion(p.regionCode)?.name].filter(Boolean).join(" · ")}</p>
                {p.poi!.address && <p className="muted">{p.poi!.address}</p>}
                {p.poi!.phone && <a className="muted" href={`tel:${p.poi!.phone}`}>{p.poi!.phone}</a>}
              </div>
            </div>
            <div className="poi-links">
              {mapLinks(p.name, p).map((l) => (
                <a key={l.label} className="btn btn-sm" href={l.href} target="_blank" rel="noopener noreferrer">{l.label}</a>
              ))}
            </div>
          </div>
        ))}
        <div className="place-chips">
          {trip.places.filter((p) => !p.poi).map((p) => (
            <button key={p.id} className="chip" onClick={() => go({ trip: null, region: p.regionCode })}>
              <Pin size={14} /> {p.name} <span className="muted" style={{ fontSize: 11.5 }}>{regionCaption(p.regionCode)}</span>
            </button>
          ))}
        </div>
      </div>
    </article>
  );
}
