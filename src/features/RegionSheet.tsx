import type { TripFull, Visit } from "../data/repo";
import { byFame, callPref, cityIn, isZone, landOf, shortPref, ZONES } from "../geo/lands";
import { childLayerUrl, getRegion, isPref, levelLabel, mapPath, partsOf, regionCaption } from "../geo/regions";
import { fmtDate } from "../lib/store";
import { go } from "../lib/router";
import Sheet, { type Snap } from "../ui/Sheet";
import TripCard from "./trips/TripCard";
import { Plus } from "../ui/bits";
import { conquest } from "../lib/stats";
import { prefsOf } from "../lib/play";
import { Bar } from "./Conquest";

type Props = {
  code: string;
  trips: TripFull[];
  seen: TripFull[]; // 숨긴 사람 글을 뺀 목록
  visit: Visit | undefined;
  snap: Snap;
  onSnap: (s: Snap) => void;
  onHeight: (h: number) => void;
  bottomOffset: number;
};

export default function RegionSheet({ code, trips, seen, visit, snap, onSnap, onHeight, bottomOffset }: Props) {
  const r = getRegion(code);
  if (!r) return null;
  const list = seen.filter((t) => t.status === "confirmed" && t.places.some((p) => partsOf(code).some((c) => p.regionPath.includes(c))));
  const far = landOf(code), jp = isPref(code), title = jp ? callPref(code) : r.name; // 해외는 널리 알려진 도시 이름으로
  const cap = jp ? `${far!.name} · ${r.name}` : `${regionCaption(code)} · ${levelLabel(code)}`.replace(/^ · /, "");
  const cq = (jp && childLayerUrl(code)) || /^KR-\d{2}$/.test(code) ? conquest(trips, code) : null;
  const zone = isZone(code) ? ZONES.find((z) => z.code === code) : null, been = zone ? prefsOf(trips, far!.code) : null;
  const todo = zone ? byFame(zone.prefs.filter((c) => !been!.has(c))) : [], got = zone ? zone.prefs.filter((c) => been!.has(c)).length : 0;
  return (
    <Sheet
      label={title}
      snap={snap}
      onSnap={onSnap}
      onHeight={onHeight}
      bottomOffset={bottomOffset}
      onClose={() => go({ region: mapPath(code).at(-2) ?? null })}
      header={
        <div className="rs-head">
          <div style={{ minWidth: 0 }}>
            <p className="muted rs-cap">{cap}</p>
            <h2 className="serif rs-title">{title}</h2>
            <p className="muted rs-meta">
              {zone && `${far!.unit} ${zone.prefs.length}곳 중 ${got}곳 · `}{visit ? `마지막 ${fmtDate(visit.last) || "날짜 없음"}` : "아직 기록이 없어요"}
            </p>
          </div>
          {visit ? <span className="stamp rs-stamp">{visit.visits}번 갔어요</span> : null}
        </div>
      }
    >
      {cq && (
        <button className="rs-conq dock-stats-btn" onClick={() => go(jp ? { tab: "land" } : { tab: "land", pop: "land-area" })}>
          <span>{jp ? "시·구·정·촌" : "시군구"} {cq.total}곳 중 <b>{cq.got}곳</b></span>
          <span style={{ width: 90 }}><Bar got={cq.got} total={cq.total} /></span>
        </button>
      )}
      {todo.length > 0 && (
        <section className="rs-todo">
          <h3>아직 안 가 본 곳</h3>
          <div>{todo.map((c) => { const pref = getRegion(c)!.name, city = cityIn(c)!; return <button key={c} onClick={() => go({ region: c })}><b>{city}</b><small>{shortPref(pref) === city ? "" : pref}</small></button>; })}</div>
        </section>
      )}
      <div className="rs-acts">
        <button className="btn btn-primary" onClick={() => go({ edit: "new" })}>
          <Plus size={18} /> 기록 남기기
        </button>
        {(far || code.startsWith("KR-")) && (
          <button className="btn btn-soft" onClick={() => go({ rec: true })}>갈 곳 추천</button>
        )}
      </div>
      {list.length === 0 && zone ? null : list.length === 0 ? (
        <p className="muted" style={{ textAlign: "center", padding: "18px 0", fontSize: 15 }}>
          {visit ? "숨긴 팀원의 기록이라 보이지 않아요." : childLayerUrl(code) ? "지도에서 더 작은 지역을 눌러 들어가 볼 수도 있어요." : "다녀왔다면 위 버튼으로 남겨 보세요."}
        </p>
      ) : (
        list.map((t, i) => <TripCard key={t.id} trip={t} i={i} />)
      )}
    </Sheet>
  );
}
