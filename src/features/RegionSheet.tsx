import type { TripFull, Visit } from "../data/repo";
import { childLayerUrl, getRegion, levelLabel, regionCaption } from "../geo/regions";
import { fmtDate } from "../lib/store";
import { go } from "../lib/router";
import Sheet, { type Snap } from "../ui/Sheet";
import TripCard from "./trips/TripCard";
import { Plus } from "../ui/bits";
import { conquest } from "../lib/stats";
import { Bar } from "./Conquest";

type Props = {
  code: string;
  trips: TripFull[];
  visit: Visit | undefined;
  snap: Snap;
  onSnap: (s: Snap) => void;
  onHeight: (h: number) => void;
  bottomOffset: number;
};

export default function RegionSheet({ code, trips, visit, snap, onSnap, onHeight, bottomOffset }: Props) {
  const r = getRegion(code);
  if (!r) return null;
  const list = trips.filter((t) => t.status === "confirmed" && t.places.some((p) => p.regionPath.includes(code)));
  const cap = regionCaption(code);
  const cq = code === "KR" || /^KR-\d{2}$/.test(code) ? conquest(trips, code) : null;
  return (
    <Sheet
      snap={snap}
      onSnap={onSnap}
      onHeight={onHeight}
      bottomOffset={bottomOffset}
      onClose={() => go({ region: r.parent })}
      header={
        <div className="rs-head">
          <div style={{ minWidth: 0 }}>
            <p className="muted rs-cap">{cap ? `${cap} · ` : ""}{levelLabel(code)}</p>
            <h2 className="serif rs-title">{r.name}</h2>
            <p className="muted rs-meta">
              {visit ? `최근 방문 ${fmtDate(visit.last) || "날짜 없음"}` : "아직 기록이 없어요"}
            </p>
          </div>
          {visit ? <span className="stamp rs-stamp">{visit.visits}회 방문</span> : null}
        </div>
      }
    >
      {cq && (
        <button className="rs-conq dock-stats-btn" onClick={() => go({ conq: true })}>
          <span>{code === "KR" ? "전국 시군구" : `${r.name} 시군구`} {cq.total}곳 중 <b>{cq.got}곳</b></span>
          <span style={{ width: 90 }}><Bar got={cq.got} total={cq.total} /></span>
        </button>
      )}
      <div style={{ display: "flex", gap: 8, margin: "4px 0 10px" }}>
        <button className="btn btn-primary" style={{ flex: 1 }} onClick={() => go({ edit: "new" })}>
          <Plus size={18} /> 기록 남기기
        </button>
        {(code === "KR" || code.startsWith("KR-")) && (
          <button className="btn" style={{ flex: 1 }} onClick={() => go({ rec: true })}>{code === "KR" ? "어디 갈래요?" : "여기는 어때요?"}</button>
        )}
      </div>
      {list.length === 0 ? (
        <p className="muted" style={{ textAlign: "center", padding: "18px 0", fontSize: 14 }}>
          {childLayerUrl(code) ? "지도에서 더 작은 지역을 눌러 들어가 볼 수도 있어요." : "다녀왔다면 위 버튼으로 남겨 보세요."}
        </p>
      ) : (
        list.map((t, i) => <TripCard key={t.id} trip={t} i={i} />)
      )}
    </Sheet>
  );
}
