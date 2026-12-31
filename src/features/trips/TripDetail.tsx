import { blogAuthor, blogSite } from "../../lib/blog";
import { ask, toast } from "../../lib/Dialog";
import type { TripFull } from "../../data/repo";
import { useState } from "react";
import { addPhotos, computeVisits, deleteTrip, markVisited, removePhoto } from "../../data/repo";
import { useStamps, usePrefs } from "../../lib/store";
import { hide } from "../../lib/hide";
import { hasDesk } from "../../lib/diag";
import type { Mark, Place } from "../../data/db";
import { Pane, Row } from "../../ui/Pane";
import { DeskLinks } from "../Help";
import { Lightbox, PhotoPick, PhotoStrip } from "../photos/Photos";
import { fmtRange } from "../../lib/store";
import { back, go, useRoute } from "../../lib/router";
import { Chevron, PageBar, Edit, Pin, Trash } from "../../ui/bits";
import YouTube from "./YouTube";
import MiniMap from "./MiniMap";
import { cityOf, getRegion, isWhole, regionCaption } from "../../geo/regions";
import Talk from "./Talk";
import { PlanRoute, stopNo } from "../RoutePage";
import { mapLinks } from "../../lib/poi";

export default function TripDetail({ trip, all }: { trip: TripFull | undefined; all: TripFull[] }) {
  const pushStamp = useStamps((s) => s.push);
  const pop = useRoute().pop;
  const me = usePrefs((s) => s.author);
  const [editPhotos, setEditPhotos] = useState(false);
  if (!trip) return null;
  const videos = trip.media.filter((m) => m.kind === "youtube" && m.youtubeId);
  const blogs = trip.media.filter((m) => m.kind === "blog" && m.url);
  const photos = trip.media.filter((m) => m.kind === "photo");
  // 사진이 먼저. 사진도 영상도 없으면 다녀온 곳 지도가 맨 위에
  const mapFirst = !photos.length && !videos.length;
  const plan = trip.status === "draft" && trip.places.some((p) => stopNo(trip.places, p)); // 계획은 도는 순서 약도로
  const goals = mapGoals(trip.places);
  const miniMap = plan ? <PlanRoute trip={trip} /> : <MiniMap codes={trip.places.map((p) => p.regionCode)} pins={trip.places.filter((p) => p.lat != null).map((p) => ({ lng: p.lng!, lat: p.lat!, name: p.name }))} href={goals.length === 1 && goals[0].links.length === 1 ? goals[0].links[0].href : undefined} onOpen={() => go({ pop: "maps" })} />;
  return (
    <article className="page" aria-label={trip.title}>
      <div className="page-inner">
        <PageBar right={
          <div style={{ display: "flex" }}>
            <button className="icon-btn" aria-label="수정" onClick={() => go({ edit: trip.id, trip: null }, { replace: true })}><Edit size={20} /></button>
            <button
              className="icon-btn"
              aria-label="삭제"
              onClick={async () => {
                if (!(await ask({ title: `'${trip.title}' 기록을 지울까요?`, message: "사진과 메모도 함께 지워져요. 30일 안에는 설정의 '지운 기록'에서 되살릴 수 있어요.", ok: "지우기", danger: true }))) return;
                await deleteTrip(trip.id);
                toast("지웠어요. 설정의 '지운 기록'에서 되살릴 수 있어요");
                back();
              }}
            ><Trash size={20} /></button>
          </div>
        } />

        <h1 className="page-title">{trip.title}</h1>
        <div className="page-meta">
          <span>{fmtRange(trip.startDate, trip.endDate)}</span>
          {trip.author && <span className="who">{trip.author} 기록</span>}
        </div>
        {trip.tags.length > 0 && (
          <div className="tags" style={{ marginTop: 8 }}>{trip.tags.map((t) => <span className="tag" key={t}>#{t}</span>)}</div>
        )}

        {trip.status === "draft" && (
          <button
            className="btn btn-primary"
            style={{ width: "100%", marginTop: 16 }}
            onClick={async () => {
              // 시 전체로 잡은 계획은 안 간 구까지 칠해지지 않게 먼저 물어봄
              const gus = trip.places.filter((p) => !p.poi).map((p) => p.regionCode), city = gus.map(cityOf).find((c, i, all) => isWhole(c) && c.startsWith("KR") && all.indexOf(c) !== i);
              if (city && !(await ask({ title: `${getRegion(city)!.name}를 모두 칠할까요?`, message: `계획에 넣은 구 ${gus.filter((c) => cityOf(c) === city).length}곳이 칠해져요. 안 간 구가 있으면 빼 주세요.`, ok: "모두 칠하기", no: "안 간 구 빼기" }))) {
                return go({ edit: trip.id, trip: null }, { replace: true });
              }
              const before = computeVisits(all);
              const fresh = [...new Set(trip.places.map((p) => p.regionCode))].filter((c) => !before.has(c));
              await markVisited(trip.id);
              if (fresh.length) pushStamp(fresh);
            }}
          >다녀왔어요 · 지도에 칠하기</button>
        )}

        {mapFirst && <div style={{ marginTop: 16 }}>{miniMap}</div>}
        <div className={`ph-grid${photos.length ? "" : " ph-none"}`} style={{ marginTop: photos.length ? 16 : 8 }}>
          <PhotoStrip
            hero
            ids={photos.map((p) => p.id)}
            onOpen={(i) => go({ pop: `photo:${i}` })}
            onRemove={editPhotos ? async (id) => { if (await ask({ title: "이 사진을 지울까요?", ok: "지우기", danger: true })) void removePhoto(id); } : undefined}
          />
          <PhotoPick onAdd={(ps) => addPhotos(trip.id, ps)} label={photos.length ? "더 넣기" : undefined} />
        </div>
        {photos.length > 0 && <div className="ph-foot">사진 {photos.length}장<button className="link-btn" onClick={() => setEditPhotos((x) => !x)}>{editPhotos ? "완료" : "정리"}</button></div>}
        {pop?.startsWith("photo:") && photos[+pop.slice(6)] && <Lightbox ids={photos.map((p) => p.id)} index={+pop.slice(6)} onClose={back} />}

        {trip.memo && (
          <>
            <div className="section-label">메모</div>
            <p className="memo">{trip.memo}</p>
          </>
        )}

        {videos.length > 0 && (
          <>
            <div className="section-label">영상</div>
            {videos.map((v) => <YouTube key={v.id} id={v.youtubeId!} start={v.startSeconds} title={v.title} />)}
          </>
        )}

        {blogs.length > 0 && (
          <>
            <div className="section-label">블로그</div>
            {blogs.map((b) => (
              <a key={b.id} className="blog-card" href={b.url} target="_blank" rel="noopener noreferrer">
                <span className="blog-ico" aria-hidden="true">{blogSite(b.url) === "네이버 블로그" ? "N" : "B"}</span>
                <span className="blog-body">
                  <b>{b.title || `${blogSite(b.url)} 글`}</b>
                  <span className="muted">{blogSite(b.url)}{blogAuthor(b.url) && ` · ${blogAuthor(b.url)}`}</span>
                </span>
                <span className="blog-go" aria-hidden="true">›</span>
              </a>
            ))}
          </>
        )}

        <Talk trip={trip} />

        <div className="section-label">{trip.status === "draft" ? "가 볼 곳" : "다녀온 곳"} {trip.places.length}</div>
        {!mapFirst && miniMap}
        {trip.places.filter((p) => p.poi).map((p) => (
          <div key={p.id} className="poi-card">
            <div className="poi-card-top">
              {plan && stopNo(trip.places, p) ? <i className="route-no">{stopNo(trip.places, p)}</i> : <Pin size={18} />}
              <div style={{ minWidth: 0 }}>
                <b>{p.name}</b>
                <p className="muted">{[p.poi!.category, getRegion(p.regionCode)?.name].filter(Boolean).join(" · ")}</p>
                {p.poi!.address && p.poi!.address !== getRegion(p.regionCode)?.name && <p className="muted">{p.poi!.address}</p>}
                {p.poi!.phone && <a className="muted" href={`tel:${p.poi!.phone}`}>{p.poi!.phone}</a>}
              </div>
            </div>
            <Links list={mapLinks(p.name, p)} />
          </div>
        ))}
        <div className="place-chips">
          {trip.places.filter((p) => !p.poi).map((p) => (
            <button key={p.id} className="chip" onClick={() => go({ trip: null, recap: null, tab: "map", region: p.regionCode })}>
              <Pin size={14} /> {p.name} <span className="muted" style={{ fontSize: 12 }}>{regionCaption(p.regionCode)}</span>
            </button>
          ))}
        </div>

        {trip.author && trip.author !== me && (
          <p className="set-foot muted">{hasDesk && <><button onClick={() => go({ pop: "report" })}>신고하기</button> · </>}<button onClick={() => void hide(trip.author)}>이 사람 글 숨기기</button></p>
        )}
        {pop === "maps" && <MapPick goals={goals} />}
        {pop?.startsWith("report") && <Report trip={trip} mark={trip.marks.find((m) => m.id === pop.slice(7))} />}
      </div>
    </article>
  );
}

const Links = ({ list }: { list: { label: string; href: string }[] }) => (
  <div className="poi-links">
    {list.map((l) => <a key={l.label} className="btn btn-sm" href={l.href} target="_blank" rel="noopener noreferrer">{l.label}</a>)}
  </div>
);

/** 약도를 눌렀을 때 볼 곳: 가게, 가게가 없으면 지역. 가는 길은 빼고 지도만 (해외는 구글 하나, 국내는 둘) */
const mapGoals = (places: Place[]) => {
  const shops = places.filter((p) => p.poi);
  return (shops.length ? shops : places).map((p) => ({ id: p.id, name: p.name, links: mapLinks(p.poi ? p.name : `${regionCaption(p.regionCode)} ${p.name}`.trim(), p).filter((l) => l.label !== "가는 길") }));
};
/** 해외 한 곳이면 이 창 없이 바로 구글 지도로 감 */
function MapPick({ goals }: { goals: ReturnType<typeof mapGoals> }) {
  return (
    <Pane title={goals.every((g) => g.links.length === 1) ? "어디를 볼까요?" : "어느 지도로 볼까요?"}>
      {goals.map((g) => g.links.length === 1
        ? <a key={g.id} className="set-row" href={g.links[0].href} target="_blank" rel="noopener noreferrer"><span className="set-l">{g.name}</span><span className="set-v">{g.links[0].label}</span><Chevron /></a>
        : <div key={g.id} className="map-pick"><b>{g.name}</b><Links list={g.links} /></div>)}
    </Pane>
  );
}

/** 기록이나 댓글 하나 신고 */
function Report({ trip, mark }: { trip: TripFull; mark?: Mark }) {
  const who = mark ? mark.author : trip.author;
  return (
    <Pane title={mark ? "댓글 신고하기" : "기록 신고하기"}>
      <p className="muted set-note">한땅연구소가 확인해요. 누가 신고했는지는 팀원에게 알리지 않아요.</p>
      <DeskLinks className="set-row" about={`${mark ? `댓글: ${mark.body}\n` : ""}기록: ${trip.title}\n쓴 사람: ${who || "이름 없음"}\n번호: ${mark?.id ?? trip.id}`} />
      {who && <><hr /><Row label="이 사람 글 숨기기" sub="내 폰에서만 안 보여요" onClick={() => void hide(who)} /></>}
    </Pane>
  );
}
