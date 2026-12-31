import { useEffect, useMemo, useRef, useState } from "react";
import { byFame, callPref, TOP_JP } from "../../geo/japan";
import { justName, naverUrl, searchJapan } from "../../lib/jpfood";
import { hasHangul, hasKakao, preloadKakao, searchKakao, searchNominatim, searchPhoton, type PoiHit } from "../../lib/poi";
import { locate } from "../../geo/locate";
import { computeVisits, dropDraftBlobs, findYoutubeOwner, saveTrip, type DraftPhoto, type TripFull } from "../../data/repo";
import { PhotoPick, PhotoStrip, Lightbox } from "../photos/Photos";
import { PhotoTip } from "../Tips";
import { dayOf } from "../../lib/photo";
import { fmtRange } from "../../lib/store";
import { useCart } from "../../lib/cart";
import { emptyDraft, nextWeekend, today, usePrefs, useDraft, useStamps } from "../../lib/store";
import DatePick from "../DatePick";
import { back, go, useRoute } from "../../lib/router";
import { parseYouTube, ytThumb, ytTitle } from "../../lib/youtube";
import { blogAuthor, blogSite, parseBlog } from "../../lib/blog";
import { distM, fmtDist, getHere, inKorea, type Here } from "../../lib/here";
import { getRegion, isWhole, levelLabel, loadCities, partsOf, pathOf, regionCaption, searchCities, searchRegions, type City } from "../../geo/regions";
import { romajiCandidates } from "../../lib/romaji";
import { Check, PageBar, Layers, Pin, PlaceName, Search, X } from "../../ui/bits";
import { TeamField } from "../Teams";
import "./form.css";

const TIP = "handdang-photo-tip"; // 사진 안내를 본 폰

type Props = { editId: string; trips: TripFull[]; hidden: boolean; initialRegion: string | null };

export default function TripForm({ editId, trips, hidden, initialRegion }: Props) {
  const { draft, setDraft, patch, toggleRegion } = useDraft();
  const author = usePrefs((s) => s.author);
  const pushStamp = useStamps((s) => s.push);
  const [q, setQ] = useState("");
  const [yt, setYt] = useState("");
  const [ytMsg, setYtMsg] = useState<string | null>(null);
  const [blog, setBlog] = useState("");
  const [blogMsg, setBlogMsg] = useState<string | null>(null);
  const [tagText, setTagText] = useState(() => (draft?.tags ?? []).map((x) => `#${x}`).join(" "));
  const [more, setMore] = useState(false);
  const [saving, setSaving] = useState(false);
  const [hits, setHits] = useState<PoiHit[]>([]);
  const [hitsBusy, setHitsBusy] = useState(false);
  const [near, setNear] = useState<(PoiHit & { dist: number })[]>([]);
  const [placeMsg, setPlaceMsg] = useState<string | null>(null);
  const [photoRegions, setPhotoRegions] = useState<string[]>([]); // 사진 GPS로 찾은 지역 (제안)
  const [photoDays, setPhotoDays] = useState<[string, string] | null>(null);
  const [noSpot, setNoSpot] = useState(false); // 사진에 위치가 없음 (카톡으로 받은 사진 등)
  const dated = useRef(false); // 날짜를 직접 골랐으면 사진 날짜로 안 바꿈
  const pop = useRoute().pop;
  const file = useRef<HTMLInputElement>(null);
  // 아직 다녀온 기록을 남긴 적이 없는 사람이 새 기록을 처음 열면 한 번
  const tip = !hidden && !pop && !!draft && !draft.id && draft.status !== "draft" && !draft.photos.length && !localStorage.getItem(TIP) && !trips.some((t) => t.status === "confirmed" && t.author === author);
  useEffect(() => { if (tip) { localStorage.setItem(TIP, "1"); go({ pop: "photo-tip" }); } }, [tip]);

  const [citiesReady, setCitiesReady] = useState(false);
  useEffect(() => { preloadKakao(); loadCities().then(() => setCitiesReady(true)); }, []);

  // 해외 검색은 이미 고른 해외 지역 근처를 먼저 (예: 후쿠오카현을 골랐으면 '이치란'은 후쿠오카 지점부터)
  const biasCode = draft ? [...draft.pois.map((x) => x.regionCode), ...draft.regionCodes].reverse().find((c) => !c.startsWith("KR")) ?? (initialRegion && !initialRegion.startsWith("KR") ? initialRegion : null) : null;
  const bias = biasCode ? getRegion(biasCode)?.center ?? null : null;
  const biasKey = bias?.join(",") ?? "";
  // 일본: 지금 고른 일본 지역, 없으면 지금 있는 일본. "교토 이치란"처럼 도시를 써도 됨
  const hereJp = localStorage.getItem("handdang-here"), jpCode = /^JP./.test(biasCode ?? "") ? biasCode : hereJp?.startsWith("JP-") ? hereJp : biasCode === "JP" ? "JP" : null, inJapan = !!jpCode;
  const lastPoi = draft?.pois.filter((x) => x.regionCode === biasCode && x.lat != null).at(-1);
  const [jp, setJp] = useState<{ q: string; hits: PoiHit[]; pref: string | null; bad?: boolean } | null>(null);
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return setJp(null);
    let live = true;
    const t = setTimeout(() => void (async () => {
      const here = inJapan ? await Promise.race([getHere(), new Promise<null>((r) => setTimeout(() => r(null), 300))]) : null;
      const near = here && !inKorea(here) ? here : lastPoi ? { lat: lastPoi.lat!, lng: lastPoi.lng! } : null;
      const r = await searchJapan(term, jpCode, near).catch(() => ({ hits: [], pref: null, bad: true }));
      if (live) setJp({ q: term, ...r });
    })(), 350);
    return () => { live = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, jpCode, lastPoi]);
  const romaji = useMemo(() => romajiCandidates(q), [q]);

  // 가게·장소 검색 (입력 멈추고 0.35초 뒤)
  //  국내: 카카오 / 해외: Photon. 한글로 쓰면 로마자로 바꿔서도 찾음 (하카타 → hakata)
  useEffect(() => {
    const term = q.trim();
    setHits([]);
    setNear([]);
    if (term.length < 2) return;
    const ac = new AbortController();
    const t = setTimeout(async () => {
      setHitsBusy(true);
      const terms = romaji.length ? romaji : [term];
      // 내 근처 (위치 허락했을 때만, 3km 안 가까운 순 3곳)
      void getHere().then(async (here: Here | null) => {
        if (!here || ac.signal.aborted) return;
        const raw = inKorea(here)
          ? hasKakao ? await searchKakao(term, here).catch(() => []) : []
          : (await Promise.all(terms.map((x) => searchPhoton(x, ac.signal, [here.lng, here.lat]).catch(() => [])))).flat();
        if (ac.signal.aborted) return;
        setNear(raw.map((h) => ({ ...h, dist: distM(here, h) })).filter((h) => h.dist <= 3000).sort((a, b) => a.dist - b.dist).slice(0, 3));
      });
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
    if (draft && (draft.id ?? (draft.status === "draft" ? "plan" : "new")) === editId) return;
    if (editId === "new" || editId === "plan") {
      const d = emptyDraft();
      if (editId === "plan") [d.startDate, d.endDate, d.status] = [...nextWeekend(), "draft"];
      if (initialRegion && initialRegion !== "KR" && initialRegion !== "JP" && getRegion(initialRegion)) d.regionCodes = isWhole(initialRegion) ? [] : [initialRegion]; // 구로 나뉜 시는 어느 구인지 직접 누름
      setDraft(d);
      setTagText("");
    } else {
      const t = trips.find((x) => x.id === editId);
      if (!t) return;
      setDraft({
        id: t.id, status: t.status, title: t.title, startDate: t.startDate, endDate: t.endDate, memo: t.memo, tags: t.tags,
        regionCodes: t.places.filter((p) => !p.poi).map((p) => p.regionCode),
        pois: t.places.filter((p) => p.poi).map((p) => ({ name: p.name, regionCode: p.regionCode, lat: p.lat, lng: p.lng, poi: p.poi! })),
        youtube: t.media.filter((m) => m.kind === "youtube").map((m) => ({ id: m.youtubeId!, start: m.startSeconds, url: m.url, title: m.title })),
        blogs: t.media.filter((m) => m.kind === "blog").map((m) => ({ url: m.url, title: m.title })),
        photos: t.media.filter((m) => m.kind === "photo").map((m) => ({
          id: m.id, width: m.width ?? 0, height: m.height ?? 0, bytes: m.bytes ?? 0, takenAt: m.takenAt ?? null, lat: m.lat ?? null, lng: m.lng ?? null,
        })),
      });
      setTagText(t.tags.map((x) => `#${x}`).join(" "));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId, trips.length]);

  // 우리가 몇 번 갔는지 (가게·지역별)
  const ours = useMemo(() => {
    const poi = new Map<string, { hit: PoiHit; regionCode: string; n: number }>();
    const region = new Map<string, number>();
    for (const t of trips) {
      if (t.status !== "confirmed") continue;
      const seenR = new Set<string>();
      for (const p of t.places) {
        for (const c of p.regionPath) if (!seenR.has(c)) { seenR.add(c); region.set(c, (region.get(c) ?? 0) + 1); }
        if (!p.poi || p.lat == null || p.lng == null) continue;
        const k = `${p.poi.source}:${p.poi.id}`;
        const cur = poi.get(k);
        if (cur) cur.n++;
        else poi.set(k, {
          n: 1, regionCode: p.regionCode,
          hit: { name: p.name, lat: p.lat, lng: p.lng, country: pathOf(p.regionCode)[0], caption: p.poi.address || regionCaption(p.regionCode), poi: p.poi },
        });
      }
    }
    return { poi: [...poi.values()], region };
  }, [trips]);
  const norm = (x: string) => x.toLowerCase().replace(/\s+/g, "");
  const ourHits = useMemo(() => {
    const k = norm(q.trim());
    if (!k) return [];
    return ours.poi.filter((o) => norm(o.hit.name).includes(k)).sort((a, b) => b.n - a.n).slice(0, 5);
  }, [q, ours]);
  // 지역은 우리가 많이 간 곳부터 (같으면 원래 정확도 순서 유지)
  const results = useMemo(() => {
    if (q.trim().length < 1) return [];
    const r = searchRegions(q);
    return r.map((x, i) => ({ x, i, n: ours.region.get(x.code) ?? 0 })).sort((a, b) => b.n - a.n || a.i - b.i).map((o) => o.x);
  }, [q, ours]);
  const cityHits = useMemo(() => (citiesReady ? searchCities(q) : []), [q, citiesReady]);
  if (!draft) return null;
  const keyOf = (h: PoiHit) => `${h.poi.source}:${h.poi.id}`;
  const ourKeys = new Set(ourHits.map((o) => keyOf(o.hit)));
  const nearShown = near.filter((h) => !ourKeys.has(keyOf(h)));
  const nearKeys = new Set(nearShown.map(keyOf));
  const jpHits = q.trim().length < 2 ? [] : (jp?.hits ?? []).filter((h) => !ourKeys.has(keyOf(h))).slice(0, inJapan || jp?.pref ? 12 : 3), jpNames = jp && jp.q === q.trim() && jp.pref && /[가-힣]/.test(q) ? justName(q, jpCode) : null;
  const restHits = hits.filter((h) => (inJapan ? h.country !== "KR" : true) && !ourKeys.has(keyOf(h)) && !nearKeys.has(keyOf(h)));
  // 일본 가게는 도시를 알아야 찾음. 국내에서만 찾은 이름이면 묻지 않음
  const askCity = !!jp && jp.q === q.trim() && !jp.pref && !jp.bad && (inJapan || (hasHangul(q) && !hitsBusy && !results.length && !cityHits.length && !ourHits.length && (jpHits.length > 0 || !hits.some((h) => h.country === "KR"))));
  const allCodes = [...draft.regionCodes, ...draft.pois.map((x) => x.regionCode)];
  const placeNames = [...draft.pois.map((x) => x.name), ...draft.regionCodes.map((c) => getRegion(c)?.name ?? "")];
  const city = !draft.id && isWhole(initialRegion) ? getRegion(initialRegion)! : null, parts = city ? partsOf(city.code) : [], gus = [...new Set([...byFame(parts), ...parts])]; // 일본은 많이 가는 곳부터
  const allGus = gus.every((c) => draft.regionCodes.includes(c)), rest = draft.regionCodes.filter((c) => !gus.includes(c));
  const placeCount = draft.regionCodes.length + draft.pois.length;
  const isPlan = draft.status === "draft";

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
    const fresh = !d.id && d.status !== "draft"; // 새 기록이면 아직 안 고른 칸을 바로 채움. 아니면 물어봄
    if (days.length) {
      if (fresh && !dated.current) patch({ startDate: days[0], endDate: days.at(-1) !== days[0] ? days.at(-1)! : null });
      setPhotoDays([days[0], days[days.length - 1]]);
    }
    // 촬영 위치 → 아직 안 고른 동네 제안
    const have = new Set([...d.regionCodes, ...d.pois.map((x) => x.regionCode)]);
    const found = new Set<string>();
    setNoSpot(ps.every((p) => p.lat == null));
    for (const p of ps) {
      if (p.lat == null || p.lng == null) continue;
      const code = await locate(p.lng, p.lat, null).catch(() => null);
      if (code && !have.has(code)) found.add(code);
    }
    const now = useDraft.getState().draft;
    if (found.size && now && fresh && !now.regionCodes.length && !now.pois.length) patch({ regionCodes: [...found] });
    else if (found.size) setPhotoRegions((x) => [...new Set([...x, ...found])]);
  }

  function addBlog(text: string) {
    setBlog("");
    setBlogMsg(null);
    const urls = parseBlog(text);
    if (!urls.length) { setBlogMsg("블로그 주소를 못 찾았어요. 주소 전체를 붙여 넣어 주세요."); return; }
    const cur = useDraft.getState().draft!;
    const have = cur.blogs ?? [];
    const add = urls.filter((u) => !have.some((b) => b.url === u)).map((u) => ({ url: u, title: "" }));
    if (!add.length) { setBlogMsg("이미 넣은 링크예요"); return; }
    patch({ blogs: [...have, ...add] });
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
    const id = await saveTrip({ ...draft, title: draft.title.trim() || autoTitle(placeNames), author: author || "" });
    // 새로 칠해지는 지역 (가장 깊은 장소들 중 처음 방문)
    const fresh = [...new Set(allCodes)].filter((c) => !before.has(c));
    if (fresh.length && !isPlan) pushStamp(fresh);
    // 계획이 된 곳은 함께 담은 목록에서 뺌 (저장 전에 그만두면 그대로 남게 여기서)
    const { picks, set } = useCart.getState(), left = picks.filter((p) => !draft.pois.some((x) => x.poi.source === p.hit.poi.source && x.poi.id === p.hit.poi.id));
    if (editId === "plan" && left.length < picks.length) set(left);
    setDraft(null);
    setSaving(false);
    // 장소가 하나면 그 지역의 상위로, 여러 곳이면 공통 상위로 이동해서 칠해진 모습 보여 주기
    const common = commonAncestor([...new Set(allCodes)]);
    go({ edit: null, pick: false, trip: null, tab: "map", region: common }, { replace: true });
    void id;
  }

  const filled = !!(draft.youtube.length || draft.blogs?.length || draft.tags.length || (draft.title && draft.title !== autoTitle(placeNames)));
  const suggestRegions = photoRegions.filter((c) => !allCodes.includes(c));
  const daysDiffer = photoDays && (photoDays[0] !== draft.startDate || (photoDays[1] !== photoDays[0] ? photoDays[1] : null) !== draft.endDate);

  const jpList = jpHits.length > 0 && <>
    <li className="results-head">일본 식당·명소</li>
    {jpHits.map((h) => (
      <li key={keyOf(h)}>
        <button role="option" aria-selected={false} onClick={() => addPoi(h)} className="poi-hit">
          <Pin size={16} />
          <span style={{ minWidth: 0 }}><b>{h.name}</b><span className="muted poi-cap">{h.caption}</span></span>
        </button>
      </li>
    ))}
  </>;
  // 사진에 날짜와 장소가 들어 있어서 다녀온 기록은 사진부터. 계획은 아직 사진이 없으니 아래에
  const photos = (
        <div className="field" style={isPlan ? { marginTop: 18 } : undefined}>
          <span>사진 {draft.photos.length > 0 && `· ${draft.photos.length}장`}</span>
          <div className={`ph-grid${draft.photos.length ? "" : " ph-none ph-row"}`}>
            <PhotoStrip
              ids={draft.photos.map((p) => p.id)}
              onOpen={(i) => go({ pop: `photo:${i}` })}
              onRemove={(id) => { patch({ photos: draft.photos.filter((p) => p.id !== id) }); void dropDraftBlobs([id]); }}
            />
            <PhotoPick onAdd={addPhotos} label={isPlan ? undefined : draft.photos.length ? "더 넣기" : "여기에 사진을 넣어 보세요"} input={file} />
          </div>
          {!isPlan && !draft.id && (!draft.photos.length ? <button className="hint ph-why" onClick={() => go({ pop: "photo-tip" })}>사진에 들어 있는 날짜와 장소를 채워 줘요</button>
            : noSpot && !placeCount && <p className="hint" style={{ marginTop: 8 }}>사진에 찍은 곳이 안 들어 있어요. 아래에서 골라 주세요.</p>)}
          {daysDiffer && photoDays && (
            <div className="ph-hint">
              <button className="btn btn-sm" onClick={() => { patch({ startDate: photoDays[0], endDate: photoDays[1] !== photoDays[0] ? photoDays[1] : null }); setPhotoDays(null); }}>
                날짜를 사진에 맞추기 ({fmtRange(photoDays[0], photoDays[1])})
              </button>
            </div>
          )}
        </div>
  );
  return (
    <div className="page form-page" hidden={hidden} aria-label="기록 추가">
      <div className="page-inner">
        <PageBar title={isPlan ? (draft.id ? "계획 수정" : "가고 싶은 곳") : draft.id ? "기록 수정" : "새 기록"} />

        {!draft.id && <TeamField />}

        {!isPlan && photos}
        {/* 장소 */}
        <div className="field" style={isPlan ? undefined : { marginTop: 18 }}>
          <span>{city && `${city.name} `}{isPlan ? "어디 가 볼까요?" : "어디 다녀왔어요?"} {placeCount > 0 && `· ${placeCount}곳`}</span>
          {city && (
            <div className="gu-pick" role="group" aria-label={`${city.name}의 ${city.code.startsWith("JP:") ? "현" : "구"}`}>
              {gus.map((c) => { const on = draft.regionCodes.includes(c); return <button key={c} type="button" aria-pressed={on} onClick={() => toggleRegion(c)}>{on && <Check size={14} />}<PlaceName code={c} /></button>; })}
              <button type="button" aria-pressed={allGus} onClick={() => patch({ regionCodes: allGus ? rest : [...rest, ...gus] })}>{allGus && <Check size={14} />}{city.name.replace(/시$/, "")} 전체</button>
            </div>
          )}
          {rest.length + draft.pois.length > 0 && (
            <div className="place-chips" style={{ marginTop: 0 }}>
              {draft.pois.map((x) => (
                <span key={x.poi.source + x.poi.id} className="chip chip-sel">
                  <Pin size={14} /> {x.name}
                  <small className="muted">{getRegion(x.regionCode)?.name}</small>
                  <button aria-label={`${x.name} 빼기`} onClick={() => patch({ pois: draft.pois.filter((y) => y !== x) })}><X size={14} /></button>
                </span>
              ))}
              {rest.map((c) => (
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
              placeholder="가게, 동네, 나라 이름"
              enterKeyHint="search"
            />
          </div>
          {(ourHits.length > 0 || nearShown.length > 0 || results.length > 0 || cityHits.length > 0 || jpHits.length > 0 || restHits.length > 0 || hitsBusy) && (
            <ul className="results" role="listbox">
              {ourHits.length > 0 && <li className="results-head">우리가 간 곳</li>}
              {ourHits.map((o) => (
                <li key={"our" + keyOf(o.hit)}>
                  <button role="option" aria-selected={false} onClick={() => addPoi(o.hit)} className="poi-hit">
                    <Pin size={16} />
                    <span style={{ minWidth: 0 }}>
                      <b>{o.hit.name}</b>
                      <span className="muted poi-cap">{regionCaption(o.regionCode) || o.hit.caption}</span>
                    </span>
                    <span className="poi-src poi-ours">{o.n}번</span>
                  </button>
                </li>
              ))}
              {nearShown.length > 0 && <li className="results-head">내 근처</li>}
              {nearShown.map((h) => (
                <li key={"near" + keyOf(h)}>
                  <button role="option" aria-selected={false} onClick={() => addPoi(h)} className="poi-hit">
                    <Pin size={16} />
                    <span style={{ minWidth: 0 }}>
                      <b>{h.name}</b>
                      <span className="muted poi-cap">{h.caption}</span>
                    </span>
                    <span className="poi-src">{fmtDist(h.dist)}</span>
                  </button>
                </li>
              ))}
              {inJapan && jpList}
              {results.length > 0 && <li className="results-head">동네·지역</li>}
              {results.map((r) => {
                const on = draft.regionCodes.includes(r.code);
                return (
                  <li key={r.code}>
                    <button role="option" aria-selected={on} onClick={() => { toggleRegion(r.code); setQ(""); }}>
                      <b>{r.name}</b> <span className="muted">{regionCaption(r.code) || levelLabel(r.code)}</span>
                      {on && <span className="stamp" style={{ marginLeft: "auto", fontSize: 12 }}>선택됨</span>}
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
              {!inJapan && jpList}
              {(restHits.length > 0 || hitsBusy) && (
                <li className="results-head">
                  가게·장소 {hitsBusy && <span className="muted">찾는 중…</span>}
                  {!hitsBusy && romaji.length > 0 && hits.some((h) => h.country !== "KR") && <span className="muted"> · 해외는 '{romaji[0]}'로도 찾았어요</span>}
                </li>
              )}
              {restHits.map((h) => (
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
          {jpNames && (
            <div className="jp-more">
              <p className="muted">{jp!.bad ? "일본 식당 목록을 못 받았어요. 인터넷을 확인해 주세요." : jpHits.length ? "찾는 곳이 없나요?" : "목록에 없는 가게예요."}</p>
              <a className="btn btn-sm" href={naverUrl(q, jpCode)} target="_blank" rel="noopener noreferrer">네이버에서 찾아보기</a>
              <button className="btn btn-sm" onClick={() => void addPoi(jpNames)}>이 이름으로 남기기</button>
            </div>
          )}
          {askCity && (
            <div className="jp-city">
              <p className="muted">{inJapan ? "어느 도시 가게예요?" : "일본 가게라면 도시를 골라 주세요"}</p>
              <div className="gu-pick">{TOP_JP.map((c) => <button key={c} type="button" onClick={() => setQ(`${callPref(c)} ${q.trim()}`)}>{callPref(c)}</button>)}</div>
            </div>
          )}
          {q.trim().length >= 2 && !((jpNames || askCity) && jpHits.length) && hasHangul(q) && !hitsBusy && !hits.some((h) => h.country !== "KR") && (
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
          <button className="btn" onClick={() => go({ pick: true, region: pickStart(allCodes, initialRegion) })}>
            <Layers size={18} /> 지도에서 여러 곳 선택
          </button>
        </div>

        <div className="field" style={{ marginTop: 18 }}>
          <span>{draft.status === "draft" ? "언제 가요?" : "언제 다녀왔어요?"}</span>
          <DatePick past={draft.status !== "draft"} value={[draft.startDate ?? today(), draft.endDate ?? draft.startDate ?? today()]}
            onChange={([a, b]) => { dated.current = true; patch({ startDate: a, endDate: b !== a ? b : null }); }} />
        </div>

        {isPlan && photos}
        {pop === "photo-tip" && !isPlan && <PhotoTip onPick={() => file.current?.click()} />}
        {pop?.startsWith("photo:") && draft.photos[+pop.slice(6)] && <Lightbox ids={draft.photos.map((p) => p.id)} index={+pop.slice(6)} onClose={back} />}

        <label className="field" style={{ marginTop: 18 }}>
          <span>메모</span>
          <textarea className="input" value={draft.memo} onChange={(e) => patch({ memo: e.target.value })} placeholder="그날 기억하고 싶은 것" />
        </label>

        {more || filled ? (
          <div onFocus={() => setMore(true)}>{/* 쓰는 중에 다 지워도 접히지 않게 */}
          <label className="field" style={{ marginTop: 18 }}>
            <span>여행 이름 <small className="muted">(비워 두면 장소 이름으로)</small></span>
            <input className="input" value={draft.title} onChange={(e) => patch({ title: e.target.value })} placeholder={autoTitle(placeNames) || "예: 강릉 1박2일"} />
          </label>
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

          {/* 블로그 */}
          <div className="field" style={{ marginTop: 18 }}>
            <span>블로그 글</span>
            {(draft.blogs ?? []).map((b) => (
              <div key={b.url} className="blog-row">
                <span className="blog-ico" aria-hidden="true">{blogSite(b.url) === "네이버 블로그" ? "N" : "B"}</span>
                <input
                  className="input"
                  value={b.title}
                  placeholder={`${blogSite(b.url)}${blogAuthor(b.url) ? ` · ${blogAuthor(b.url)}` : ""} (제목을 써 두면 좋아요)`}
                  onChange={(e) => patch({ blogs: (draft.blogs ?? []).map((x) => (x.url === b.url ? { ...x, title: e.target.value } : x)) })}
                />
                <button className="icon-btn" aria-label="링크 빼기" onClick={() => patch({ blogs: (draft.blogs ?? []).filter((x) => x.url !== b.url) })}><X size={18} /></button>
              </div>
            ))}
            <input
              className="input"
              value={blog}
              inputMode="url"
              placeholder="링크 붙여넣기 (네이버 블로그, 티스토리…)"
              onChange={(e) => setBlog(e.target.value)}
              onPaste={(e) => { const t = e.clipboardData.getData("text"); if (t) { e.preventDefault(); addBlog(t); } }}
              onKeyDown={(e) => e.key === "Enter" && addBlog(blog)}
              onBlur={() => blog && addBlog(blog)}
            />
            {blogMsg && <p className="hint" role="status">{blogMsg}</p>}
          </div>
          <label className="field" style={{ marginTop: 18 }}>
            <span>태그</span>
            <input className="input" value={tagText} onChange={(e) => { setTagText(e.target.value); patch({ tags: e.target.value.split(/[\s,#]+/).filter(Boolean) }); }} placeholder="#먹방 #바다" />
          </label>
          </div>
        ) : <button className="btn form-more" onClick={() => setMore(true)}>더 적기 <small className="muted">이름 · 유튜브 · 블로그 · 태그</small></button>}
      </div>

      <div className="form-save">
        <button className="btn btn-primary" style={{ width: "100%", maxWidth: 640 }} disabled={saving || placeCount === 0} onClick={save}>
          {placeCount === 0 ? (isPlan ? "가 볼 곳을 하나 이상 골라 주세요" : "다녀온 곳을 하나 이상 골라 주세요") : isPlan ? "계획 저장" : "저장하고 지도에 칠하기"}
        </button>
      </div>
    </div>
  );
}

/** 지도 선택을 어디서 시작할지: 이미 고른 곳의 상위, 없으면 한국 */
function pickStart(codes: string[], at: string | null): string {
  if (!codes.length) return at?.startsWith("JP") ? "JP" : "KR";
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
