import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import MapView from "./map/MapView";
import { computeVisits, dropDraftBlobs, relocateOverseas, useAllTrips } from "./data/repo";
import { childLayerUrl, geoVersion, getRegion, loadIndex, partsOf, pathOf } from "./geo/regions";
import { isLand, landOf } from "./geo/lands";
import { back, go, leavePick, useRoute } from "./lib/router";
import { useSeen } from "./lib/hide";
import { usePrefs, useDraft, useStamps } from "./lib/store";
import { Breadcrumb, Check, Clock, Flag, Gear, MapIcon, Plus, Seal, Search, X } from "./ui/bits";
import { why } from "./lib/diag";
import { barStyle } from "./lib/native";
import type { Snap } from "./ui/Sheet";
import RegionSheet from "./features/RegionSheet";
import TripDetail from "./features/trips/TripDetail";
import TripForm from "./features/trips/TripForm";
import Recommend from "./features/Recommend";
import RecLand from "./features/RecLand";
import Timeline from "./features/Timeline";
import RecapPage from "./features/Recap";
import Passport from "./features/Passport";
import Old from "./features/Old";
import Conquest from "./features/Conquest";
import { abroadOf, firstVisits } from "./lib/stats";
import { weekNo, weekQuest } from "./lib/play";
import Nudge from "./features/Nudge";
import { TeamInvite } from "./features/Team";
import { TeamPick, TeamPill } from "./features/Teams";
import FindRegion, { useSpot } from "./features/FindRegion";
import HomeSearch from "./features/HomeSearch";
import Settings from "./features/Settings";
import Conquered from "./features/Conquered";
import { getHere, inKorea, refusedHere, type Here } from "./lib/here";
import { lastPlace } from "./lib/native";
import { locate } from "./geo/locate";
import { Goal, MapCard, Flags } from "./features/Hud";
import Login from "./features/Login";
import Terms from "./features/Terms";
import Start from "./features/Start";
import InstallPrompt from "./features/InstallPrompt";
import { useSession } from "./sync/auth";
import { hasSupabase, supabase } from "./sync/supabase";
import { SCOPE, famNow } from "./data/scope";
import { clearAll, isOwner, markLoggedOut, saveMyName, startSync, stopSync, syncNow, unsentAll, useMe, useSync, useTeams } from "./sync/sync";
import { listenOpen, loadPush, useWanted } from "./sync/push";
import { ask, toast } from "./lib/Dialog";
import "./app.css";

const HERE = "handdang-here";
export default function App() {
  useTheme();
  const [ready, setReady] = useState(false);
  const session = useSession();
  useEffect(() => { loadIndex().then(() => { setReady(true); void relocateOverseas(); }); }, []);
  const uid = session?.user.id, me = useMe((s) => s.me), failed = useSync((s) => !!s.error);
  // 이 폰에 다른 계정의 기록이 남아 있으면 비운 뒤에 시작 (가족끼리 섞이지 않게)
  useEffect(() => { if (hasSupabase && session === null) markLoggedOut(); }, [session]);
  const [mine, setMine] = useState<string | null>(null), [agreed, setAgreed] = useState(false);
  useEffect(() => {
    if (!uid) return setMine(null);
    let off = false;
    void (async () => {
      if (!isOwner(uid)) {
        const n = await unsentAll();
        if (n && !(await ask({ title: "다른 계정의 기록이 남아 있어요", message: `아직 서버에 안 올라간 것이 ${n}개 있어요. 계속하면 이 폰에서 지워져요.`, ok: "지우고 계속", danger: true }))) return void supabase!.auth.signOut({ scope: "local" });
        await clearAll();
        isOwner(uid);
        if (SCOPE) return location.reload();
      }
      if (off) return;
      setMine(uid);
      startSync();
      void loadPush();
    })();
    const deaf = listenOpen(() => void syncNow());
    return () => { off = true; deaf(); stopSync(); };
  }, [uid]);
  if (hasSupabase && session === null) return <Login />;
  if (!ready || session === undefined || (uid && mine !== uid)) return <div className="boot paper"><Seal size={72} /></div>;
  if (session && !session.user.user_metadata?.terms && !agreed) return <Terms onAgree={() => setAgreed(true)} />;
  if (uid && !me && !famNow() && !failed) return <div className="boot paper"><Seal size={72} /></div>; // 팀이 있는지 아직 모름: 빈 지도를 스치지 않게
  if (me && !me.family_id && me.open_start) return <Start email={session?.user.email} />;
  return <><Main /><InstallPrompt /></>;
}

function useTheme() {
  const pref = usePrefs((s) => s.theme), color = usePrefs((s) => s.color);
  const [sys, setSys] = useState(() => matchMedia("(prefers-color-scheme: dark)").matches);
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const f = () => setSys(mq.matches);
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, []);
  const theme = pref === "system" ? (sys ? "dark" : "light") : pref;
  // 지도가 첫 렌더에서 CSS 변수를 읽으므로 렌더 중에 바로 반영
  const root = document.documentElement;
  if (root.dataset.theme !== theme) root.dataset.theme = theme;
  if (root.dataset.color !== color) root.dataset.color = color;
  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", getComputedStyle(root).getPropertyValue("--paper").trim());
    barStyle(theme === "dark");
  }, [theme, color]);
  return `${theme} ${color}`;
}

function Main() {
  const route = useRoute();
  const theme = useTheme();

  const trips = useAllTrips();
  const all = trips ?? [];
  const seen = useSeen(all); // 글을 보여 주는 화면은 이것, 색칠과 세기는 all
  const visits = useMemo(() => computeVisits(all), [all]);
  const draft = useDraft((s) => s.draft);
  const toggleRegion = useDraft((s) => s.toggleRegion);
  const author = usePrefs((s) => s.author);
  const home = usePrefs((s) => s.home);
  const stamps = useStamps((s) => s.stamps);

  const [snap, setSnap] = useState<Snap>("peek");
  const [sheetH, setSheetH] = useState(0);
  const onHeight = useCallback((h: number) => setSheetH(h), []);
  useEffect(() => setSnap("peek"), [route.region]);

  const region = route.region && getRegion(route.region) ? route.region : null;
  const picking = route.pick && !!draft;
  const spot = useSpot();
  useEffect(() => { if (spot && spot.region !== region) useSpot.setState(null, true); }, [region]); // 다른 곳으로 가면 찾은 점은 지움
  const formOpen = !!route.edit;
  // 기록 화면을 '뒤로'로 닫으면 쓰던 초안은 버림 (안 그러면 다음 새 기록에 이전 장소가 남음). 고친 게 있으면 먼저 물어봄
  const lastEdit = useRef(route.edit);
  useEffect(() => {
    if (route.edit) { lastEdit.current = route.edit; return; }
    const { draft: d, base, setDraft } = useDraft.getState();
    if (!d) return;
    const drop = () => { void dropDraftBlobs(d.photos.map((p) => p.id)); setDraft(null); };
    if (JSON.stringify(d) === base) return drop();
    void ask({ title: "쓰던 내용을 버릴까요?", message: "아직 저장하지 않았어요.", ok: "버리기", no: "계속 쓰기", danger: true })
      .then((yes) => (yes ? drop() : go({ edit: lastEdit.current })));
  }, [route.edit]);
  // 알림을 눌러 들어왔으면 그 기록이 도착하는 대로 엶
  const wanted = useWanted((s) => s.trip);
  useEffect(() => {
    if (!wanted) return;
    if (!trips?.some((t) => t.id === wanted)) { const t = setTimeout(() => useWanted.setState({ trip: null }), 30_000); return () => clearTimeout(t); } // 안 오면 그만 기다림
    useWanted.setState({ trip: null });
    go({ tab: "map", rec: false, recap: null, home: false, edit: null, trip: wanted });
  }, [wanted, trips]);
  // 이번 주 퀘스트를 깬 순간 알려 줌 (열 때 이미 깨져 있던 것은 빼고)
  const week = useMemo(() => { const q = weekQuest(all); return trips ? `${weekNo()}:${q.got >= q.need}` : ""; }, [trips]);
  const wasWeek = useRef("");
  useEffect(() => {
    if (wasWeek.current === week.replace("true", "false") && week.endsWith("true")) toast("이번 주 퀘스트 성공!");
    wasWeek.current = week;
  }, [week]);
  // '앞으로' 가서 이미 끝난 여러 곳 고르기나 지운 기록에 닿으면 빈 화면 대신 바탕 화면으로
  const gone = !!trips && !!route.trip && !seen.some((t) => t.id === route.trip);
  useEffect(() => { if (gone) go({ trip: null }, { replace: true }); }, [gone]);
  useEffect(() => { if (route.pick && !useDraft.getState().draft) go({ pick: false, edit: null }, { replace: true }); }, [route.pick]);
  const atHome = !region || region === "KR" || isLand(region); // 첫 화면: 우리나라 지도 (한 단계 위는 세계)
  const hud = !picking && (!region || pathOf(region).length === 1); // 지역 안에서는 이름이 아래 시트에 있으니 위 카드를 빼고 지도를 넓게
  const showSheet = route.tab === "map" && !atHome && !picking && !route.trip && !formOpen && !route.rec;
  const showTabs = !formOpen && !route.trip && !route.rec && !route.recap && !route.home;

  // 다른 화면이 덮은 동안, 뒤에 남은 화면의 단추가 키보드나 화면 읽기에 잡히지 않게
  const over = !!(route.trip || route.recap || route.rec || route.home || (formOpen && !picking) || route.pop?.startsWith("old"));

  const stats = useMemo(() => {
    let sido = 0;
    for (const code of visits.keys()) {
      const r = getRegion(code);
      if (r?.level === 1 && code.startsWith("KR-")) sido++;
    }
    return { sido, trips: all.filter((t) => t.status === "confirmed").length };
  }, [visits, all]);

  const abroad = useMemo(() => abroadOf(visits), [visits]);
  const pulling = useSync((s) => s.phase === "syncing" && !s.lastSync); // 처음 여는 팀: 받는 중에 '첫 땅' 안내가 스치지 않게
  // 해외만 다녀온 팀은 빈 우리나라 대신 세계 지도부터. 열 때 한 번만: 폰에 있던 기록이면 바로, 처음 받는 팀이면 다 받은 뒤.
  // 그 사이 다른 곳을 눌렀으면 그대로 둠
  const opened = useRef(false), fresh = useRef(false);
  useEffect(() => {
    if (opened.current || !trips) return;
    if (location.hash !== "#/r/KR") { opened.current = true; return; }
    if (!trips.length) { fresh.current = true; return; }
    if (fresh.current && pulling) return;
    opened.current = true;
    if (abroad.length > 0 && !visits.has("KR") && !landOf(localStorage.getItem(HERE))) go({ region: null }, { replace: true });
  }, [trips, pulling, abroad, visits, route.region]);

  const tabH = 60;
  // 지도가 아래 카드나 폰의 시계·버튼 줄에 가리지 않게 (알림을 묻는 카드는 더 큼)
  const [dockH, setDockH] = useState(68);
  const dock = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const see = new ResizeObserver(() => setDockH(el.offsetHeight));
    see.observe(el);
    return () => see.disconnect();
  }, []);
  const css = getComputedStyle(document.documentElement), safe = (v: string) => parseFloat(css.getPropertyValue(v)) || 0;
  const bottomInset = showSheet ? sheetH : (picking ? 150 : Math.max(150, tabH + dockH + 14)) + safe("--safe-bottom");

  const onTap = useCallback(
    (code: string, o: { drillable: boolean; inFocus: boolean }) => {
      if (picking) {
        if (o.drillable) go({ region: code });
        else toggleRegion(code);
        return;
      }
      if (code !== route.region) go({ region: code });
      else if (!o.drillable) setSnap((s) => (s === "peek" ? "half" : s));
    },
    [picking, route.region, toggleRegion],
  );

  const many = useTeams((s) => s.teams.length > 1);
  const pillRow = many && !hud; // 지역 안에서만 팀 이름표가 한 줄을 따로 씀
  const empty = trips !== undefined && all.length === 0 && !pulling;
  // 계획(가고 싶은 곳)의 지역과 모든 상위 지역 → 지도에 연한 살구색
  const planCodes = useMemo(() => [...new Set(all.filter((t) => t.status === "draft").flatMap((t) => t.places.flatMap((p) => p.regionPath)))], [all]);

  // 냥이는 지금 있는 곳에. 틀린 곳에 서 있지 않게, 찾기 전에는 지난번에 있던 지역에 세우고 처음이면 세우지 않음.
  // 끝내 못 찾았을 때만 가장 최근에 간 곳에 (지역 이름만 이 폰에 기억)
  const [hereCode, setHereCode] = useState(() => localStorage.getItem(HERE)), [lost, setLost] = useState(false);
  const ready = !!trips;
  useEffect(() => {
    if (!ready) return;
    const stand = async (h: Here | null) => {
      const code = h && (await locate(h.lng, h.lat, inKorea(h) ? "KR" : null).catch(() => null));
      if (code) { setHereCode(code); localStorage.setItem(HERE, code); }
      return !!code;
    };
    const find = async () => {
      if (document.hidden) return;
      let now = false; // 더 정확한 위치가 먼저 오면 그대로
      void lastPlace().then((h) => { if (h && !now) void stand(h); });
      now = await getHere().then((h) => { now = !!h; return stand(h); });
      if (now) return;
      if (refusedHere()) { localStorage.removeItem(HERE); setHereCode(null); }
      setLost(true);
    };
    void find();
    document.addEventListener("visibilitychange", find);
    return () => document.removeEventListener("visibilitychange", find);
  }, [ready]);
  // 일본·베트남·대만·태국에 있으면 그 나라 지도로 열고, 돌아오면 다시 우리나라로. 그 사이 다른 곳을 눌렀으면 그대로 둠
  const auto = useRef("KR");
  useEffect(() => {
    if (!auto.current || !trips) return;
    if (location.hash !== `#/r/${auto.current}`) { auto.current = ""; return; }
    const want = hereCode && (landOf(hereCode)?.code ?? "KR");
    if (want && want !== auto.current) { auto.current = want; go({ region: want }, { replace: true }); }
  }, [hereCode, trips, route]);
  const lastCode = useMemo(() => {
    const t = all.filter((t) => t.status === "confirmed" && t.places.length).sort((a, b) => (b.startDate ?? "").localeCompare(a.startDate ?? ""))[0];
    return t?.places[0].regionCode ?? null;
  }, [all]);

  // 지금 보는 지역이 더 들어갈 수 없는 단계(동, 해외 나라)면 그 안의 가게 핀
  const pins = useMemo(() => {
    if (!region || childLayerUrl(region)) return [];
    return seen.filter((t) => t.status === "confirmed").flatMap((t) =>
      t.places.filter((p) => p.lat != null && p.poi && p.regionPath.includes(region)).map((p) => ({ lng: p.lng!, lat: p.lat!, name: p.name, tripId: t.id })));
  }, [seen, region]);

  const chosen = useMemo(() => (draft ? [...draft.regionCodes, ...draft.pois.map((x) => x.regionCode)] : []), [draft]);

  return (
    <div className={`app${pillRow ? " many" : ""}`}>
      <Behind off={over || route.tab !== "map"}>
      <MapView
        region={region}
        visits={visits}
        pick={picking}
        selected={chosen}
        bottomInset={bottomInset}
        topInset={safe("--safe-top") + (picking ? 60 : hud ? 130 : 66) + (pillRow && !picking ? 52 : 0)}
        theme={theme}
        onTap={onTap}
        onBackground={() => {}}
        onZoomTo={(code) => go({ region: code })}
        pins={picking ? [] : pins}
        plans={planCodes}
        home={home}
        spot={spot?.region === region ? spot : null}
        cat={picking ? null : hereCode ?? (lost ? lastCode : null)}
        onPin={(id) => go({ trip: id })}
      />

      {/* 상단: 우리 땅 게이지 + 지금 보는 곳 */}
      {route.pop !== "find" && <header className="top">
        {!picking && !hud && <TeamPill />}
        {hud ? trips && <MapCard region={region} visits={visits} trips={all} /> : (
          <div className="top-row">
            <Breadcrumb code={region} onGo={(c) => go({ region: c })} />
            {!picking && <button className="find" onClick={() => go({ pop: "find" })} aria-label="지역 찾기"><Search size={18} /></button>}
          </div>
        )}
      </header>}

      {/* 빈 화면 안내 */}
      {empty && route.tab === "map" && atHome && !formOpen && (
        <div className="empty card">
          <img src="./art/pose/pair.webp" alt="냥이와 나비" width={150} height={150} style={{ margin: "-14px 0 -10px" }} />
          <h2 className="serif">첫 땅에 깃발을 꽂아 볼까요?</h2>
          <p className="muted">다녀온 곳을 기록하면 지도가 예쁘게 칠해져요.</p>
          <button className="btn btn-primary" onClick={() => go({ edit: "new" })}><Plus size={18} /> 첫 여행 기록하기</button>
          <button className="btn empty-old" onClick={() => go({ pop: "old" })}>예전에 다녀온 곳 한꺼번에 칠하기</button>
        </div>
      )}

      {!author && !empty && atHome && route.tab === "map" && !formOpen && !route.trip && (
        <WhoAmI />
      )}

      {/* 아래: 소식이나 다음 목표 + 기록 */}
      {route.tab === "map" && !showSheet && !picking && !formOpen && !route.trip && !empty && (
        <div className="dock" ref={dock}>
          {!region && abroad.length > 0 ? <nav className="goal card flag-row" aria-label="다녀온 나라"><div><Flags list={abroad} /></div></nav> : author && atHome ? <Nudge trips={seen}><Goal trips={all} land={region!} /></Nudge> : <Goal trips={all} />}
          <button className="fab btn btn-primary" onClick={() => go({ edit: "new" })}><Plus size={22} />쓰기</button>
        </div>
      )}

      {showSheet && (
        <RegionSheet
          code={region!}
          trips={all}
          seen={seen}
          visit={visits.get(region!)}
          snap={snap}
          onSnap={setSnap}
          onHeight={onHeight}
          bottomOffset={showTabs ? tabH : 0}
        />
      )}

      </Behind>

      {picking && draft && <PickBar region={region} selected={draft.regionCodes} />}

      <Behind off={over}>
      {route.tab === "land" && <Conquest trips={all} stats={stats} abroad={abroad} />}
      {route.tab === "timeline" && <Timeline trips={seen} />}
      {route.tab === "settings" && <Settings geoVersion={geoVersion} />}
      </Behind>

      {route.recap && !route.trip && (route.recap === "pass" ? <Passport trips={seen} /> : <RecapPage year={Number(route.recap)} trips={seen} />)}
      {route.rec && region && !formOpen && (landOf(region) ? <RecLand code={region} trips={all} /> : <Recommend code={region} trips={all} />)}
      {route.trip && <TripDetail trip={seen.find((t) => t.id === route.trip)} all={all} />}
      {formOpen && trips && <TripForm editId={route.edit!} trips={all} hidden={picking} initialRegion={region} />}

      {trips && (route.pop === "old" || route.pop?.startsWith("old:")) && <Old trips={all} />}
      {route.home && <HomeSearch />}
      {route.pop === "find" && <FindRegion region={region} visits={visits} />}
      {route.pop === "team" && <TeamInvite lands={firstVisits(all).size} onClose={back} />}

      {route.pop === "teams" && <TeamPick onClose={back} />}

      {showTabs && !picking && (
        <nav className="tabs" aria-label="메뉴">
          <Tab on={route.tab === "map"} onClick={() => go({ tab: "map" })} icon={<MapIcon />} label="지도" />
          <Tab on={route.tab === "land"} onClick={() => go({ tab: "land" })} icon={<Flag />} label="우리 땅" />
          <Tab on={route.tab === "timeline"} onClick={() => go({ tab: "timeline" })} icon={<Clock />} label="기록" />
          <Tab on={route.tab === "settings"} onClick={() => go({ tab: "settings" })} icon={<Gear />} label="설정" />
        </nav>
      )}

      {stamps[0] && <Conquered key={stamps[0].id} id={stamps[0].id} codes={stamps[0].codes} trips={all} />}
    </div>
  );
}

/** 덮인 동안 못 누르게 하고, 다시 나오면 마지막에 누르던 곳으로 초점을 돌려놓음 */
function Behind({ off, children }: { off: boolean; children: ReactNode }) {
  const last = useRef<HTMLElement | null>(null), was = useRef(off);
  useEffect(() => {
    if (was.current && !off && document.activeElement === document.body) last.current?.focus({ preventScroll: true });
    was.current = off;
  }, [off]);
  return <div inert={off} style={{ display: "contents" }} onFocus={(e) => { last.current = e.target.matches("button, a") ? e.target : null; }}>{children}</div>;
}

function Tab({ on, onClick, icon, label }: { on: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button className={on ? "on" : ""} onClick={onClick} aria-current={on ? "page" : undefined}>
      {icon}
      <span>{label}</span>
    </button>
  );
}

function PickBar({ region, selected }: { region: string | null; selected: string[] }) {
  const toggle = useDraft((s) => s.toggleRegion);
  const r = getRegion(region);
  const parts = region ? partsOf(region) : [], here = !!region && parts.every((c) => selected.includes(c)); // 구로 나뉜 시는 구를 모두
  return (
    <div className="pickbar card" role="region" aria-label="여러 곳 선택">
      <p className="pick-help">
        {region && childLayerUrl(region) ? "지역을 눌러 들어가고, 가장 작은 지역을 눌러 선택해요" : "다녀온 곳을 모두 눌러 주세요"}
      </p>
      <div className="pick-chips">
        {selected.length === 0 ? <span className="muted">아직 고른 곳이 없어요</span> :
          selected.map((c) => <button key={c} className="chip chip-sel" aria-label={`${getRegion(c)?.name} 빼기`} onClick={() => toggle(c)}>{getRegion(c)?.name} <X size={14} /></button>)}
      </div>
      <div className="pick-actions">
        {r && (
          <button className="btn btn-sm" onClick={() => parts.filter((c) => selected.includes(c) === here).forEach(toggle)}>
            {here ? <><Check size={16} /> {r.name} 선택됨</> : <>{r.name} 통째로 선택</>}
          </button>
        )}
        <button className="btn btn-primary btn-sm" onClick={leavePick}>
          함께 다녀옴 {selected.length > 0 && `· ${selected.length}곳`}
        </button>
      </div>
    </div>
  );
}

function WhoAmI() {
  const [name, setName] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const save = () => { if (name.trim()) saveMyName(name).catch((e) => setErr(why(e))); };
  return (
    <form className="who-ask card" role="dialog" aria-label="이름 정하기" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <p><b>팀원에게 보일 이름을 정해 주세요</b><br /><span className="muted">기록에 작게 표시돼요</span></p>
      <div style={{ display: "flex", gap: 8, width: "100%" }}>
        <input className="input" style={{ flex: 1, minWidth: 0 }} value={name} maxLength={20} onChange={(e) => setName(e.target.value)} placeholder="예: 아빠, 엄마" />
        <button className="btn btn-sm btn-primary" disabled={!name.trim()}>저장</button>
      </div>
      {err && <p className="hint">{err}</p>}
    </form>
  );
}
