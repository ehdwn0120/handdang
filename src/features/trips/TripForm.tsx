import { useEffect, useMemo, useState } from "react";
import { hasHangul, hasKakao, preloadKakao, searchKakao, searchNominatim, searchPhoton, type PoiHit } from "../../lib/poi";
import { locate } from "../../geo/locate";
import { computeVisits, dropDraftBlobs, findYoutubeOwner, saveTrip, type DraftPhoto, type TripFull } from "../../data/repo";
import { PhotoPick, PhotoStrip, Lightbox } from "../photos/Photos";
import { dayOf } from "../../lib/photo";
import { fmtRange } from "../../lib/store";
import { emptyDraft, usePrefs, useDraft, useStamps } from "../../lib/store";
import { go } from "../../lib/router";
import { parseYouTube, ytThumb, ytTitle } from "../../lib/youtube";
import { getRegion, levelLabel, loadCities, pathOf, regionCaption, searchCities, searchRegions, type City } from "../../geo/regions";
import { romajiCandidates } from "../../lib/romaji";
import { Back, Layers, Pin, Search, X } from "../../ui/bits";
import "./form.css";

type Props = { editId: string; trips: TripFull[]; hidden: boolean; initialRegion: string | null };

export default function TripForm({ editId, trips, hidden, initialRegion }: Props) {
  const { draft, setDraft, patch, toggleRegion } = useDraft();
  const author = usePrefs((s) => s.author);
  const pushStamp = useStamps((s) => s.push);
  const [q, setQ] = useState("");
  const [yt, setYt] = useState("");
  const [ytMsg, setYtMsg] = useState<string | null>(null);
  const [tagText, setTagText] = useState("");
  const [saving, setSaving] = useState(false);
  const [hits, setHits] = useState<PoiHit[]>([]);
  const [hitsBusy, setHitsBusy] = useState(false);
  const [placeMsg, setPlaceMsg] = useState<string | null>(null);
  const [photoRegions, setPhotoRegions] = useState<string[]>([]); // 사진 GPS로 찾은 지역 (제안)
  const [photoDays, setPhotoDays] = useState<[string, string] | null>(null);
  const [lb, setLb] = useState<number | null>(null);

  const [citiesReady, setCitiesReady] = useState(false);
  useEffect(() => { preloadKakao(); loadCities().then(() => setCitiesReady(true)); }, []);

  // 해외 검색은 이미 고른 해외 지역 근처를 먼저 (예: 후쿠오카현을 골랐으면 '이치란'은 후쿠오카 지점부터)
  const biasCode = draft ? [...draft.pois.map((x) => x.regionCode), ...draft.regionCodes].reverse().find((c) => !c.startsWith("KR")) ?? (initialRegion && !initialRegion.startsWith("KR") ? initialRegion : null) : null;
  const bias = biasCode ? getRegion(biasCode)?.center ?? null : null;
  const biasKey = bias?.join(",") ?? "";
  const romaji = useMemo(() => romajiCandidates(q), [q]);

  // 가게·장소 검색 (입력 멈추고 0.35초 뒤)
  //  국내: 카카오 / 해외: Photon. 한글로 쓰면 로마자로 바꿔서도 찾음 (하카타 → hakata)
  useEffect(() => {
    const term = q.trim();
    setHits([]);
    if (term.length < 2) return;
    const ac = new AbortController();
    const t = setTimeout(async () => {
      setHitsBusy(true);
      const terms = romaji.length ? romaji : [term];
      const [kr, ...world] = await Promise.all([
        hasKakao ? searchKakao(term).catch(() => []) : Promise.resolve([]),
        ...terms.map((x) => searchPhoton(x, ac.signal, bias).catch(() => [])),
      ]);
      if (ac.signal.aborted) return;
      const seen = new Set<string>();
      // 같은 곳이 여러 번(역 노선별 등) 나오면 하나로: id 또는 이름+약 200m 이내
      const abroad = world.flat().filter((h) => {
        const k2 = `${h.name}|${h.lat.toFixed(3)}|${h.lng.toFixed(3)}`;
        if (seen.has(h.poi.id) || seen.has(k2)) return false;
        seen.add(h.poi.id); seen.add(k2);
        return true;
      });
      setHits([...kr, ...abroad]);
      setHitsBusy(false);
    }, 350);
    return () => { clearTimeout(t); ac.abort(); setHitsBusy(false); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, biasKey]);

  // 폼 열 때 초안 준비 (지도 선택 모드를 다녀와도 유지)
  useEffect(() => {
    if (draft && (draft.id ?? "new") === editId) return;
    if (editId === "new") {
      const d = emptyDraft();
      if (initialRegion && getRegion(initialRegion)) d.regionCodes = [initialRegion];
      setDraft(d);
      setTagText("");
    } else {
      const t = trips.find((x) => x.id === editId);
      if (!t) return;
      setDraft({
        id: t.id, title: t.title, startDate: t.startDate, endDate: t.endDate, memo: t.memo, tags: t.tags,
        regionCodes: t.places.filter((p) => !p.poi).map((p) => p.regionCode),
        pois: t.places.filter((p) => p.poi).map((p) => ({ name: p.name, regionCode: p.regionCode, lat: p.lat, lng: p.lng, poi: p.poi! })),
        youtube: t.media.filter((m) => m.kind === "youtube").map((m) => ({ id: m.youtubeId!, start: m.startSeconds, url: m.url, title: m.title })),
        photos: t.media.filter((m) => m.kind === "photo").map((m) => ({
          id: m.id, width: m.width ?? 0, height: m.height ?? 0, bytes: m.bytes ?? 0, takenAt: m.takenAt ?? null, lat: m.lat ?? null, lng: m.lng ?? null,
        })),
      });
      setTagText(t.tags.map((x) => `#${x}`).join(" "));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId, trips.length]);

  const results = useMemo(() => (q.trim().length >= 1 ? searchRegions(q) : []), [q]);
  const cityHits = useMemo(() => (citiesReady ? searchCities(q) : []), [q, citiesReady]);
  if (!draft) return null;
  const allCodes = [...draft.regionCodes, ...draft.pois.map((x) => x.regionCode)];
  const placeNames = [...draft.pois.map((x) => x.name), ...draft.regionCodes.map((c) => getRegion(c)?.name ?? "")];
  const placeCount = draft.regionCodes.length + draft.pois.length;

  function addCity(c: City) {
    return addPoi({
      name: c.name, lat: c.lat, lng: c.lng, country: c.country, caption: "",
      poi: { source: "city", id: `${c.country}:${c.en}`, address: "", category: "도시", phone: "", url: "" },
    });
  }

  async function addPoi(h: PoiHit) {
    setPlaceMsg(null);
    const cur = useDraft.getState().draft!;
    if (cur.pois.some((x) => x.poi.source === h.poi.source && x.poi.id === h.poi.id)) { setQ(""); return; }
    const code = await locate(h.lng, h.lat, h.country);
    if (!code) { setPlaceMsg(`'${h.name}'이(가) 어느 지역인지 못 찾았어요. 동네 이름으로 골라 주세요.`); return; }
    const d = useDraft.getState().draft!;
    patch({ pois: [...d.pois, { name: h.name, regionCode: code, lat: h.lat, lng: h.lng, poi: h.poi }] });
    setQ("");
  }

  async function addPhotos(ps: DraftPhoto[]) {
    const d = useDraft.getState().draft!;
    patch({ photos: [...d.photos, ...ps] });
    // 촬영 날짜 → 날짜 맞추기 제안
    const days = [...d.photos, ...ps].map((p) => p.takenAt).filter((x): x is number => !!x).map(dayOf).sort();
    if (days.length) setPhotoDays([days[0], days[days.length - 1]]);
    // 촬영 위치 → 아직 안 고른 동네 제안
    const have = new Set([...d.regionCodes, ...d.pois.map((x) => x.regionCode)]);
    const found = new Set<string>();
    for (const p of ps) {
      if (p.lat == null || p.lng == null) continue;
      const code = await locate(p.lng, p.lat, null).catch(() => null);
      if (code && !have.has(code)) found.add(code);
    }
    if (found.size) setPhotoRegions((x) => [...new Set([...x, ...found])]);
  }

  async function addYoutube(text: string) {
    setYtMsg(null);
    const lines = text.split(/\s+/).filter(Boolean);
    let added = 0;
    for (const line of lines) {
      const ref = parseYouTube(line);
      if (!ref) { setYtMsg("유튜브 링크가 아닌 것 같아요"); continue; }
      const cur = useDraft.getState().draft!;
      if (cur.youtube.some((y) => y.id === ref.id)) { setYtMsg("이미 넣은 영상이에요"); continue; }
      const owner = await findYoutubeOwner(ref.id, cur.id);
      if (owner) setYtMsg(`이 영상은 이미 '${owner.title}'에 연결돼 있어요. 그래도 추가했어요.`);
      patch({ youtube: [...cur.youtube, { ...ref, title: "" }] });
      added++;
      ytTitle(ref.id).then((title) => {
        if (!title) return;
        const d = useDraft.getState().draft!;
        useDraft.getState().patch({
          youtube: d.youtube.map((y) => (y.id === ref.id ? { ...y, title } : y)),
          title: d.title || title,
        });
      });
    }
    if (added) setYt("");
  }

  async function save() {
    if (!draft) return;
    setSaving(true);
    const before = computeVisits(trips);
    const tags = tagText.split(/[\s,#]+/).map((s) => s.trim()).filter(Boolean);
    const id = await saveTrip({ ...draft, title: draft.title.trim() || autoTitle(placeNames), tags, author: author || "" });
    // 새로 칠해지는 지역 (가장 깊은 장소들 중 처음 방문)
    const fresh = [...new Set(allCodes)].filter((c) => !before.has(c));
    if (fresh.length) pushStamp(fresh);
    setDraft(null);
    setSaving(false);
    // 장소가 하나면 그 지역의 상위로, 여러 곳이면 공통 상위로 이동해서 칠해진 모습 보여 주기
    const common = commonAncestor([...new Set(allCodes)]);
    go({ edit: null, pick: false, trip: null, tab: "map", region: common }, { replace: true });
    void id;
  }

  const cancel = () => {
    void dropDraftBlobs(draft.photos.map((p) => p.id));
    setDraft(null);
    history.back();
  };
  const suggestRegions = photoRegions.filter((c) => !allCodes.includes(c));
  const daysDiffer = photoDays && (photoDays[0] !== draft.startDate || (photoDays[1] !== photoDays[0] ? photoDays[1] : null) !== draft.endDate);

  return (
    <div className="page paper form-page" hidden={hidden} aria-label="기록 추가">
      <div className="page-inner">
        <div className="page-bar">
          <button className="icon-btn" onClick={cancel} aria-label="닫기"><Back /></button>
          <strong>{draft.id ? "기록 수정" : "새 기록"}</strong>
          <span style={{ width: 44 }} />
        </div>

        {/* 장소 */}
        <div className="field">
          <span>어디 다녀왔어요? {placeCount > 0 && `· ${placeCount}곳`}</span>
          {placeCount > 0 && (
            <div className="place-chips" style={{ marginTop: 0 }}>
              {draft.pois.map((x) => (
                <span key={x.poi.source + x.poi.id} className="chip chip-sel">
                  <Pin size={14} /> {x.name}
                  <small className="muted">{getRegion(x.regionCode)?.name}</small>
                  <button aria-label={`${x.name} 빼기`} onClick={() => patch({ pois: draft.pois.filter((y) => y !== x) })}><X size={14} /></button>
                </span>
              ))}
              {draft.regionCodes.map((c) => (
                <span key={c} className="chip chip-sel">
                  {getRegion(c)?.name}
                  <small className="muted">{regionCaption(c)}</small>
                  <button aria-label={`${getRegion(c)?.name} 빼기`} onClick={() => toggleRegion(c)}><X size={14} /></button>
                </span>
              ))}
            </div>
          )}
          <div className="search">
            <Search size={18} />
            <input
              className="input"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="가게·동네·나라 (예: 대방동, 도톤보리, 오사카)"
              enterKeyHint="search"
            />
          </div>
          {(results.length > 0 || cityHits.length > 0 || hits.length > 0 || hitsBusy) && (
            <ul className="results" role="listbox">
              {results.length > 0 && <li className="results-head">동네·지역</li>}
              {results.map((r) => {
                const on = draft.regionCodes.includes(r.code);
                return (
                  <li key={r.code}>
                    <button role="option" aria-selected={on} onClick={() => { toggleRegion(r.code); setQ(""); }}>
                      <b>{r.name}</b> <span className="muted">{regionCaption(r.code) || levelLabel(r.code)}</span>
                      {on && <span className="stamp" style={{ marginLeft: "auto", fontSize: 11 }}>선택됨</span>}
                    </button>
                  </li>
                );
              })}
              {cityHits.length > 0 && <li className="results-head">해외 도시</li>}
              {cityHits.map((c) => (
                <li key={c.country + c.en}>
                  <button role="option" aria-selected={false} onClick={() => addCity(c)}>
                    <b>{c.name}</b> <span className="muted">{getRegion(c.country)?.name} · {c.en}</span>
                  </button>
                </li>
              ))}
              {(hits.length > 0 || hitsBusy) && (
                <li className="results-head">
                  가게·장소 {hitsBusy && <span className="muted">찾는 중…</span>}
                  {!hitsBusy && romaji.length > 0 && hits.some((h) => h.country !== "KR") && <span className="muted"> · 해외는 '{romaji[0]}'로도 찾았어요</span>}
                </li>
              )}
              {hits.map((h) => (
                <li key={h.poi.source + h.poi.id}>
                  <button role="option" aria-selected={false} onClick={() => addPoi(h)} className="poi-hit">
                    <Pin size={16} />
                    <span style={{ minWidth: 0 }}>
                      <b>{h.name}</b>
                      <span className="muted poi-cap">{h.caption}</span>
                    </span>
                    <span className="poi-src">{h.poi.source === "kakao" ? "카카오" : getRegion(h.country)?.name ?? "해외"}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {q.trim().length >= 2 && hasHangul(q) && !hitsBusy && !hits.some((h) => h.country !== "KR") && (
            <button
              className="btn btn-sm"
              onClick={async () => {
                setHitsBusy(true);
                const r = await searchNominatim(q.trim()).catch(() => []);
                setHits((h) => [...h, ...r]);
                setHitsBusy(false);
                if (!r.length) setPlaceMsg("해외에서도 못 찾았어요. 영어나 현지어로 써 보세요 (예: dotonbori).");
              }}
            >해외에서 한글 지명으로 찾기</button>
          )}
          {!hasKakao && q.trim().length >= 2 && <p className="muted" style={{ fontSize: 12 }}>국내 가게 검색은 카카오 키를 넣으면 켜져요. 지금은 동네 이름과 해외 장소만 찾아요.</p>}
          {placeMsg && <p className="hint">{placeMsg}</p>}
          {suggestRegions.length > 0 && (
            <div className="ph-hint">
              <span className="muted" style={{ fontSize: 13 }}>사진 찍은 곳</span>
              {suggestRegions.map((c) => (
                <button key={c} className="chip" onClick={() => toggleRegion(c)}>
                  + {getRegion(c)?.name} <small className="muted">{regionCaption(c)}</small>
                </button>
              ))}
            </div>
          )}
          <button className="btn" onClick={() => go({ pick: true, region: pickStart(allCodes) })}>
            <Layers size={18} /> 지도에서 여러 곳 선택
          </button>
        </div>

        <label className="field" style={{ marginTop: 18 }}>
          <span>여행 이름 <small className="muted">(비워 두면 장소 이름으로)</small></span>
          <input className="input" value={draft.title} onChange={(e) => patch({ title: e.target.value })} placeholder={autoTitle(placeNames) || "예: 강릉 1박2일"} />
        </label>

        <div className="row2" style={{ marginTop: 18 }}>
          <label className="field">
            <span>시작일</span>
            <input className="input" type="date" value={draft.startDate ?? ""} onChange={(e) => patch({ startDate: e.target.value || null })} />
          </label>
          <label className="field">
            <span>종료일 (당일이면 비워 둬요)</span>
            <input className="input" type="date" value={draft.endDate ?? ""} min={draft.startDate ?? undefined} onChange={(e) => patch({ endDate: e.target.value || null })} />
          </label>
        </div>

        {/* 유튜브 */}
        <div className="field" style={{ marginTop: 18 }}>
          <span>유튜브 영상</span>
          {draft.youtube.map((y) => (
            <div key={y.id} className="yt-row">
              <img src={ytThumb(y.id, "mq")} alt="" onError={(e) => (e.currentTarget.style.visibility = "hidden")} />
              <input
                className="input"
                value={y.title}
                placeholder="제목 가져오는 중… (직접 써도 돼요)"
                onChange={(e) => patch({ youtube: draft.youtube.map((x) => (x.id === y.id ? { ...x, title: e.target.value } : x)) })}
              />
              <button className="icon-btn" aria-label="영상 빼기" onClick={() => patch({ youtube: draft.youtube.filter((x) => x.id !== y.id) })}><X size={18} /></button>
            </div>
          ))}
          <input
            className="input"
            value={yt}
            inputMode="url"
            placeholder="링크 붙여넣기 (youtu.be/…, 쇼츠도 돼요)"
            onChange={(e) => setYt(e.target.value)}
            onPaste={(e) => { const t = e.clipboardData.getData("text"); if (t) { e.preventDefault(); addYoutube(t); } }}
            onKeyDown={(e) => e.key === "Enter" && addYoutube(yt)}
            onBlur={() => yt && addYoutube(yt)}
          />
          {ytMsg && <p className="hint" role="status">{ytMsg}</p>}
        </div>

        {/* 사진 */}
        <div className="field" style={{ marginTop: 18 }}>
          <span>사진 {draft.photos.length > 0 && `· ${draft.photos.length}장`}</span>
          <div className="ph-grid">
            <PhotoStrip
              ids={draft.photos.map((p) => p.id)}
              onOpen={setLb}
              onRemove={(id) => { patch({ photos: draft.photos.filter((p) => p.id !== id) }); void dropDraftBlobs([id]); }}
            />
            <PhotoPick onAdd={addPhotos} />
          </div>
          {daysDiffer && photoDays && (
            <div className="ph-hint">
              <button className="btn btn-sm" onClick={() => { patch({ startDate: photoDays[0], endDate: photoDays[1] !== photoDays[0] ? photoDays[1] : null }); setPhotoDays(null); }}>
                날짜를 사진에 맞추기 ({fmtRange(photoDays[0], photoDays[1])})
              </button>
            </div>
          )}
        </div>
        {lb != null && <Lightbox ids={draft.photos.map((p) => p.id)} index={lb} onClose={() => setLb(null)} />}

        <label className="field" style={{ marginTop: 18 }}>
          <span>메모</span>
          <textarea className="input" value={draft.memo} onChange={(e) => patch({ memo: e.target.value })} placeholder="그날 기억하고 싶은 것" />
        </label>

        <label className="field" style={{ marginTop: 18 }}>
          <span>태그</span>
          <input className="input" value={tagText} onChange={(e) => setTagText(e.target.value)} placeholder="#먹방 #바다" />
        </label>
      </div>

      <div className="form-save">
        <button className="btn btn-primary" style={{ width: "100%", maxWidth: 640 }} disabled={saving || placeCount === 0} onClick={save}>
          {placeCount === 0 ? "다녀온 곳을 하나 이상 골라 주세요" : "저장하고 지도에 칠하기"}
        </button>
      </div>
    </div>
  );
}

/** 지도 선택을 어디서 시작할지: 이미 고른 곳의 상위, 없으면 한국 */
function pickStart(codes: string[]): string {
  if (!codes.length) return "KR";
  const p = pathOf(codes[codes.length - 1]);
  return p.length > 1 ? p[p.length - 2] : p[0];
}

function commonAncestor(codes: string[]): string | null {
  if (!codes.length) return null;
  const paths = codes.map(pathOf);
  const out: string[] = [];
  for (let i = 0; ; i++) {
    const c = paths[0][i];
    if (!c || !paths.every((p) => p[i] === c)) break;
    out.push(c);
  }
  // 장소 한 곳이면 그 상위(하위 경계가 보이는 곳)로
  if (codes.length === 1 && out.length > 1) return out[out.length - 2];
  return out.at(-1) ?? null;
}

/** 이름을 안 쓰면 장소 이름으로: "대방동", "대방동 · 여의동", "대방동 외 2곳" */
function autoTitle(names: string[]): string {
  names = names.filter(Boolean);
  if (names.length <= 2) return names.join(" · ");
  return `${names[0]} 외 ${names.length - 1}곳`;
}
