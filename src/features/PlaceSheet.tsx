// 추천 카드를 누르면: 가게·장소 브리핑 (고른 이유 + 아는 정보 전부 + 바로가기)
import { isLand } from "../geo/lands";
import { Fragment, useEffect, useState } from "react";
import { distM, fmtDist } from "../lib/here";
import { areaOf, mapLink, parkingNear, wayLink, type PoiHit } from "../lib/poi";
import { blogSays, blogTop, badPic, photoFor, tour, useBadPics, type BlogHit, type Photo, type Say } from "../lib/tour";
import { X } from "../ui/bits";
import { useModal } from "../ui/Pane";
import type { Rec } from "./Recommend";

// 관광공사 상세 항목 (종류별)
const INTRO: Record<string, [string, string][]> = {
  "39": [["firstmenu", "대표 메뉴"], ["treatmenu", "메뉴"], ["opentimefood", "영업시간"], ["restdatefood", "쉬는 날"], ["reservationfood", "예약"], ["parkingfood", "주차"], ["packing", "포장"], ["infocenterfood", "문의"]],
  "12": [["usetime", "이용 시간"], ["restdate", "쉬는 날"], ["parking", "주차"], ["expguide", "체험"], ["expagerange", "체험 나이"], ["chkbabycarriage", "유모차"], ["infocenter", "문의"]],
  "15": [["eventplace", "장소"], ["playtime", "시간"], ["usetimefestival", "요금"], ["sponsor1", "주최"], ["sponsor1tel", "문의"]],
};

/** 관광공사 글은 <br>·&amp; 같은 HTML이 섞여 옴 → 글자만 */
function plain(html?: string) {
  if (!html) return "";
  const d = new DOMParser().parseFromString(html.replace(/<br\s*\/?>/gi, "\n"), "text/html");
  return (d.body.textContent ?? "").trim();
}

// 세 줄 요약에 쓰는 항목 (종류별). 여기 쓴 항목은 아래 자세한 정보에서 뺌
const BRIEF: Record<string, [string, string][]> = {
  "39": [["reservationfood", "예약"], ["parkingfood", "주차"]],
  "12": [["usetime", "이용"], ["parking", "주차"]],
  "15": [["eventplace", "장소"], ["playtime", "시간"]],
};

/** 긴 소개글 → 첫 문장 한 줄 */
function firstLine(t: string) {
  // 이름·주소만 있는 짧은 문장은 건너뛰고, 15자 넘는 첫 문장
  const parts = t.replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s/);
  const one = parts.find((x) => x.length >= 15) ?? parts.join(" ");
  return one.length > 70 ? one.slice(0, 68) + "…" : one;
}

type Info = { overview: string; homepage: string; intro: Record<string, string> };

export default function PlaceSheet({ rec, from, base, been, on, onToggle, onClose }: {
  rec: Rec; from: { lat: number; lng: number }; base: string; been: boolean; on: boolean; onToggle: () => void; onClose: () => void;
}) {
  const box = useModal<HTMLElement>(onClose);
  const h = rec.hit;
  const isTour = h.poi.source === "tour";
  const [info, setInfo] = useState<Info | null>(null);
  const [loading, setLoading] = useState(isTour);

  useEffect(() => {
    if (!isTour) return;
    let live = true;
    const id = h.poi.id, type = rec.tourType ?? "";
    Promise.all([
      tour("detailCommon2", { contentId: id }).catch(() => []),
      INTRO[type] ? tour("detailIntro2", { contentId: id, contentTypeId: type }).catch(() => []) : Promise.resolve([]),
    ]).then(([c, i]) => {
      if (!live) return;
      const common = (c[0] ?? {}) as unknown as Record<string, string>;
      const intro = (i[0] ?? {}) as unknown as Record<string, string>;
      const homepage = common.homepage?.match(/href="([^"]+)"/)?.[1] ?? "";
      setInfo({
        overview: plain(common.overview),
        homepage: homepage.startsWith("http") ? homepage : "",
        intro: Object.fromEntries((INTRO[type] ?? []).map(([k]) => [k, plain(intro[k])])),
      });
      setLoading(false);
    });
    return () => { live = false; };
  }, [h.poi.id, rec.tourType, isTour]);

  const area = areaOf(h), jp = isLand(h.country);
  // 블로그 후기: 카카오(다음) 블로그 검색 맨 위 글
  const [blog, setBlog] = useState<BlogHit | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    setBlog(undefined);
    blogTop(`${area} ${h.name}`.trim(), h.name).then((b) => live && setBlog(b)).catch((e) => { console.warn("blog", e); if (live) setBlog(null); });
    return () => { live = false; };
  }, [area, h.name]);

  // 사진 없는 곳: 다음 이미지 검색 사진 (출처 함께 표시)
  const [gp, setGp] = useState<Photo | null>(null), bad = useBadPics();
  useEffect(() => {
    if (rec.img) return;
    let live = true;
    photoFor(h).then((p) => live && setGp(p));
    return () => { live = false; };
  }, [rec.img, h, bad]);

  const type = rec.tourType ?? "";
  const briefKeys = jp ? [] : isTour ? BRIEF[type] ?? [] : [["", "예약"], ["", "주차"]] as [string, string][];
  // 관광공사 정보에 주차·예약이 없으면: 근처 주차장 + 블로그 후기에서 찾기
  const [found, setFound] = useState<{ lot: PoiHit | null; 주차: Say | null; 예약: Say | null } | null>(null);
  const lacks = (l: string) => !loading && briefKeys.some(([k, x]) => x === l && !info?.intro[k]);
  const needPark = lacks("주차"), needBook = lacks("예약");
  useEffect(() => {
    let live = true;
    setFound(null);
    const no = () => null;
    if (needPark || needBook) Promise.all([
      needPark ? parkingNear(h).catch(no) : null,
      needPark ? blogSays(h.name, area, "주차").catch(no) : null,
      needBook ? blogSays(h.name, area, "예약").catch(no) : null,
    ]).then(([lot, park, book]) => live && setFound({ lot, 주차: park, 예약: book }));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [h.poi.id, area, needPark, needBook]);

  /** 세 줄 요약의 한 칸. 보여 줄 게 없으면 null → 줄을 숨김 */
  function brief(k: string, l: string) {
    if (loading) return "…";
    if (info?.intro[k]) return info.intro[k];
    if (l !== "주차" && l !== "예약") return null;
    if (!found) return "…";
    const say = found[l], lot = l === "주차" ? found.lot : null;
    if (!say && !lot) return l === "예약" && h.poi.phone ? <a className="ps-say" href={`tel:${h.poi.phone}`}>전화로 물어보기 ›</a> : null;
    return <>
      {lot && <a className="ps-say" href={(lot.poi.url || `https://map.kakao.com/link/map/${encodeURIComponent(lot.name)},${lot.lat},${lot.lng}`).replace(/^http:/, "https:")} target="_blank" rel="noopener noreferrer">
        가까운 주차장: {lot.name} · {fmtDist(distM(h, lot))} ›</a>}
      {say && <a className="ps-say" href={say.url} target="_blank" rel="noopener noreferrer">{say.text} <small>블로그 후기{say.year && ` ${say.year}년`} ›</small></a>}
    </>;
  }

  const oneLine = info?.overview ? firstLine(info.overview) : "";
  const rows = (INTRO[type] ?? []).filter(([k]) => !briefKeys.some(([b]) => b === k))
    .map(([k, l]) => [l, info?.intro[k] ?? ""] as [string, string]).filter(([, v]) => v);
  const mapUrl = mapLink(h);
  const blogUrl = `https://m.search.naver.com/search.naver?where=m_blog&query=${encodeURIComponent(`${area} ${h.name}`.trim())}`;
  const kind = h.poi.category.split(" > ").at(-1);

  return (
    <div className="ps-back" onClick={onClose}>
      <section ref={box} className="ps" role="dialog" aria-modal="true" aria-label={`${h.name} 정보`} onClick={(e) => e.stopPropagation()}>
        <div className="ps-handle" aria-hidden />
        {rec.img && <div className="ps-img" style={{ backgroundImage: `url(${rec.img})` }} />}
        {!rec.img && gp && (
          <div className="ps-img" style={{ backgroundImage: `url(${gp.uri})` }}>
            <small className="ps-credit">사진: 다음 검색 · {gp.site}</small>
            <button className="ps-bad" onClick={() => badPic(gp)}>사진이 달라요</button>
          </div>
        )}
        <div className="ps-head">
          <h2>{h.name}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="닫기"><X /></button>
        </div>
        <div className="ps-tags">
          {rec.badge && <span className="rec-badge static">{rec.badge}</span>}
          {been && <span className="rec-been static">가 봤어요</span>}
          {kind && <span className="muted">{kind}</span>}
          {base && <span className="muted">{base}에서 {fmtDist(distM(from, h))}</span>}
        </div>

        {rec.why && (
          <div className="ps-why">
            <b>이래서 골랐어요</b>
            <p>{rec.why}{been ? " · 전에 가 본 곳이에요" : ""}</p>
          </div>
        )}

        <dl className="ps-rows">
          {rec.note && <><dt>기간</dt><dd>{rec.note}</dd></>}
          {h.poi.address && <><dt>주소</dt><dd>{h.poi.address}</dd></>}
          {h.poi.phone && <><dt>전화</dt><dd>{h.poi.phone}</dd></>}
        </dl>

        <div className="ps-brief">
          {briefKeys.map(([k, l]) => {
            const v = brief(k, l);
            return v && <p key={l}><b>{l}</b><span>{v}</span></p>;
          })}
          {(oneLine || loading) && <p><b>한줄</b><span>{oneLine || "…"}</span></p>}
        </div>

        {blog && (
          <a className="ps-blog" href={blog.url} target="_blank" rel="noopener noreferrer">
            <small>블로그 후기 · {blog.blogname || "블로그"}</small>
            <b>{blog.title}</b>
          </a>
        )}

        {rows.length > 0 && (
          <dl className="ps-rows">
            {rows.map(([l, v]) => <Fragment key={l}><dt>{l}</dt><dd>{v}</dd></Fragment>)}
          </dl>
        )}
        {loading && <p className="muted ps-wait">자세한 정보를 불러오는 중…</p>}
        {info?.overview && <p className="ps-over">{info.overview}</p>}

        <div className="ps-acts">
          {h.poi.phone && <a className="btn" href={`tel:${h.poi.phone}`}>전화</a>}
          {jp && <a className="btn" href={wayLink(h.name, h)} target="_blank" rel="noopener noreferrer">가는 길</a>}
          <a className="btn" href={mapUrl} target="_blank" rel="noopener noreferrer">{jp ? "구글 지도" : "지도"}</a>
          <a className="btn" href={blog?.url ?? blogUrl} target="_blank" rel="noopener noreferrer">블로그 후기</a>
          {info?.homepage && <a className="btn" href={info.homepage} target="_blank" rel="noopener noreferrer">홈페이지</a>}
        </div>
        <button className={`btn ${on ? "" : "btn-primary"}`} style={{ width: "100%", marginTop: 10 }} onClick={onToggle}>
          {on ? "추가한 곳에서 빼기" : "추가"}
        </button>
      </section>
    </div>
  );
}
