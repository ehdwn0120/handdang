// 예전에 다녀온 곳을 한꺼번에 칠하기: 시·도를 고르고, 다녀온 시·군·구를 톡톡. 날짜 없는 기록 하나에 모음
import { useEffect, useMemo, useState } from "react";
import { computeVisits, oldTrip, paintOld, type TripFull } from "../data/repo";
import { childrenOf, cityOf, getRegion, loadGeo, partsOf, shortSido, sidos, smoothUrl } from "../geo/regions";
import { toast } from "../lib/Dialog";
import { back, go, useRoute } from "../lib/router";
import { usePrefs, useStamps } from "../lib/store";
import { Check, PageBar } from "../ui/bits";
import "./game.css";

const SGG = /^KR-\d{5}$/;
/** 제주 그림은 여행 구역 넷이라, 누르면 그 구역이 속한 시로 */
const ZONE: Record<string, string> = { "KR-50N": "KR-50110", "KR-50W": "KR-50110", "KR-50E": "KR-50130", "KR-50S": "KR-50130" };
const own = (c: string) => ZONE[c] ?? cityOf(c);
/** 우리나라에서 쓰는 화면 자리 (위도 36도쯤에서 가로를 줄임) */
const xy = ([x, y]: GeoJSON.Position) => [Math.round(x * 809), Math.round(-y * 1000)];
const landsOf = (sido: string) => [...new Set(childrenOf(sido).filter((r) => SGG.test(r.code)).map((r) => cityOf(r.code)))].map((c) => getRegion(c)!).sort((a, b) => a.name.localeCompare(b.name, "ko"));

let kept: Set<string> | null = null; // 저장 전에 뒤로 갔다 와도 고른 것이 남게

export default function Old({ trips }: { trips: TripFull[] }) {
  const pop = useRoute().pop ?? "", sido = pop.startsWith("old:") ? pop.slice(4) : null;
  const old = useMemo(() => oldTrip(trips), [trips]);
  const locked = useMemo(() => computeVisits(trips.filter((t) => t !== old)), [trips, old]); // 다른 기록으로 이미 칠한 땅
  const saved = useMemo(() => new Set((old?.places ?? []).filter((p) => !p.poi).map((p) => p.regionCode)), [old]);
  const [on, setOn] = useState<Set<string>>(() => kept ?? new Set(saved));
  const [busy, setBusy] = useState(false);
  const has = (c: string) => partsOf(c).some((x) => on.has(x));
  const toggle = (c: string) => {
    if (locked.has(c)) return toast(`${getRegion(c)?.name}, 이미 칠한 땅이에요`);
    const s = new Set(on), was = has(c);
    for (const x of partsOf(c)) if (was) s.delete(x); else s.add(x); // 구로 나뉜 시는 구를 모두
    setOn(kept = s);
    navigator.vibrate?.(8);
  };
  const open = (s: string) => { const l = landsOf(s); if (l.length === 1) toggle(l[0].code); else go({ pop: `old:${s}` }); };

  const [lands, setLands] = useState<{ code: string; d: string }[]>([]), [box, setBox] = useState("0 0 1 1");
  useEffect(() => {
    let live = true;
    void loadGeo(smoothUrl(sido ?? "KR")!).then((g) => {
      if (!live) return;
      const shapes = g.features.map((f) => ({ code: f.properties!.code as string, rings: (f.geometry as GeoJSON.MultiPolygon).coordinates.flat().map((r) => r.map(xy)) }));
      const at = shapes.flatMap((s) => s.rings.flat()), x = at.map((p) => p[0]), y = at.map((p) => p[1]);
      const l = Math.min(...x), t = Math.min(...y), w = Math.max(...x) - l, h = Math.max(...y) - t, m = Math.max(w, h) * .03;
      setBox([l - m, t - m, w + m * 2, h + m * 2].join(" "));
      setLands(shapes.map((s) => ({ code: s.code, d: s.rings.map((r) => `M${r.join("L")}Z`).join("") })));
    }).catch(() => {}); // 못 불러오면 아래 이름 단추로
    return () => { live = false; };
  }, [sido]);
  const color = (z: string) => (sido ? (locked.has(own(z)) ? "--v3" : has(own(z)) ? "--v1" : "") : locked.has(z) || [...on].some((x) => x.startsWith(z)) ? "--v1" : "") || "--map-land";

  const add = [...on].filter((c) => !saved.has(c)), cut = [...saved].filter((c) => !on.has(c)), dirty = add.length + cut.length > 0;
  const save = async () => {
    setBusy(true);
    await paintOld(old, [...on], usePrefs.getState().author);
    kept = null;
    go({ pop: null, tab: "map", region: "KR" }, { replace: true });
    if (add.length) useStamps.getState().push(add); else toast("고쳤어요");
  };
  const list = sido ? landsOf(sido) : sidos();
  const count = (l: string[]) => new Set(l.map(cityOf)).size;
  const n = (s: string) => count([...on].filter((c) => c.startsWith(s)));
  return (
    <main className="spin old" aria-label="예전에 다녀온 곳 칠하기">
      <PageBar title={sido ? shortSido(getRegion(sido)?.name ?? "") : "예전에 다녀온 곳"} />
      <p className="old-tip">{sido ? "다녀온 곳을 모두 눌러 주세요" : "시·도를 누르면 안으로 들어가요"}</p>
      <div className="spin-map"><svg viewBox={box} aria-hidden="true">
        <path className="rim" d={lands.map((l) => l.d).join("")} />
        {lands.map((l) => <path key={l.d} d={l.d} fill={`var(${color(l.code)})`} onClick={() => (sido ? toggle(own(l.code)) : open(l.code))} />)}
      </svg></div>
      <div className={sido ? "old-names" : "old-names four"}>
        {list.map((r) => {
          const lock = !!sido && locked.has(r.code), yes = sido ? lock || has(r.code) : n(r.code) > 0;
          return (
            <button key={r.code} className={yes ? "on" : ""} aria-pressed={sido ? yes : undefined} disabled={lock} onClick={() => (sido ? toggle(r.code) : open(r.code))}>
              {yes && !!sido && <Check size={14} />}{sido ? r.name : shortSido(r.name)}{!sido && n(r.code) > 0 && <b>{n(r.code)}</b>}
            </button>
          );
        })}
      </div>
      <div className="spin-foot">
        {sido ? <button className="btn btn-primary" onClick={back}>{shortSido(getRegion(sido)?.name ?? "")} 다 골랐어요</button>
          : <button className="btn btn-primary" disabled={!dirty || busy} onClick={() => void save()}>{add.length ? `${count(add)}곳 한꺼번에 칠하기` : cut.length ? "고친 대로 저장하기" : "다녀온 곳을 골라 주세요"}</button>}
      </div>
    </main>
  );
}
