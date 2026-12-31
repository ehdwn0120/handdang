// 지역 찾기: 이름을 치고 고르면 지도가 그곳으로 가서 선택됨. 가게 이름은 기록 쓰기와 추천에서 찾음
import { useEffect, useMemo, useRef, useState } from "react";
import { create } from "zustand";
import type { Visit } from "../data/repo";
import { callPref, landOf, LANDS, shortPref, townsIn } from "../geo/lands";
import { locate } from "../geo/locate";
import { cityOf, getRegion, isPref, levelLabel, loadCities, regionCaption, searchCities, searchRegions, shortSido, sidos, townSpots, type Spot } from "../geo/regions";
import { back, go } from "../lib/router";
import { Back, Pin, X } from "../ui/bits";

/** 찾은 도시나 섬의 자리. 그 지역을 보는 동안만 지도에 점으로 */
export const useSpot = create<(Spot & { region: string }) | null>(() => null);

type Hit = { key: string; name: string; sub: string; code: string; spot?: string; at?: Spot["at"]; part?: boolean }; // part: 지역의 일부라 다녀온 횟수를 말할 수 없음
const flat = (s: string) => s.replace(/\s+/g, "").toLowerCase();
/** 제주는 시 대신 여행 구역으로 들어감 */
const JEJU: Record<string, string> = { "KR-50110": "KR-50", "KR-50130": "KR-50S" };

const bare = (n: string) => flat(n).replace(/(특별자치시|특별자치도|특별시|광역시|[시군구읍면동도현정촌])$/, "");

export function findRegions(q: string): Hit[] {
  const s = flat(q), out: Hit[] = [];
  if (s.length < 2) return out;
  const has = (...names: string[]) => names.some((n) => flat(n).includes(s));
  const korea = (code: string) => { const r = getRegion(code)!; out.push({ key: code, code: JEJU[code] ?? code, name: r.name, sub: regionCaption(code) || levelLabel(code) }); };
  if ("독도".startsWith(s)) out.push({ key: "독도", name: "독도", sub: "경상북도 울릉군 울릉읍", code: "KR-47940", at: [131.8665, 37.2415], part: true });
  for (const r of sidos()) if (has(shortSido(r.name))) korea(r.code); // 충남, 경북
  for (const l of Object.values(LANDS)) for (const z of l.zones) {
    if (z.prefs.length > 1 && has(z.name)) out.push({ key: z.code, code: z.code, name: z.name, sub: `${l.name} · ${l.zone}` });
    for (const p of z.prefs) {
      const pref = getRegion(p)!.name, sub = `${l.name} · ${pref}`, towns = townsIn(p), found = towns.filter((t) => has(t));
      for (const t of found) out.push({ key: p + t, code: p, name: t, sub, spot: t, part: t !== towns[0] });
      if (!found.length && has(callPref(p), pref, shortPref(pref))) out.push({ key: p, code: p, name: callPref(p), sub });
    }
  }
  for (const { code } of searchRegions(q, 40)) {
    if (isPref(code) || (landOf(code) && out.some((h) => h.spot && bare(getRegion(code)!.name) === flat(h.spot)))) continue; // 위에 이미 나온 도시
    const up = cityOf(code);
    if (up !== code && has(getRegion(up)!.name)) korea(up); // 수원 → 수원시와 그 안의 구
    korea(code);
  }
  for (const c of searchCities(q, 8)) {
    if (c.country === "KR" || !getRegion(c.country) || out.some((h) => bare(h.spot ?? h.name) === bare(c.name) && h.code?.startsWith(`${c.country}-`))) continue; // 위에 이미 나온 곳
    out.push({ key: c.country + c.en + c.lat, code: c.country, name: c.name, sub: `${getRegion(c.country)!.name} · ${c.en}`, at: [c.lng, c.lat], part: true });
  }
  // 이름이 꼭 맞는 곳, 그 이름으로 시작하는 곳, 나머지 순. 같으면 큰 지역부터
  const score = (h: Hit) => (flat(h.name) === s || bare(h.name) === s ? 0 : flat(h.name).startsWith(s) ? 10 : 20) + (h.at ? 2 : getRegion(h.code)?.level ?? 0);
  return out.filter((h, i) => out.findIndex((x) => x.key === h.key) === i).sort((a, b) => score(a) - score(b)).slice(0, 20);
}

/** 아직 안 쳤을 때 바로 고를 수 있는 곳 */
const POPULAR = ["제주", "부산", "강릉", "경주", "여수", "도쿄", "오사카", "다낭"];

/** 지도 위에서 바로 찾음: 위에는 검색창, 그 아래 결과. 지도는 그대로 보임 */
export default function FindRegion({ region, visits }: { region: string | null; visits: Map<string, Visit> }) {
  const [q, setQ] = useState(""), [ready, setReady] = useState(false), input = useRef<HTMLInputElement>(null);
  useEffect(() => { void loadCities().then(() => setReady(true)); }, []);
  const hits = useMemo(() => findRegions(q), [q, ready]), s = flat(q);
  const quick = landOf(region)?.top.slice(0, 8).map(callPref) ?? POPULAR;
  const pick = async (h: Hit | undefined) => {
    if (!h) return;
    input.current?.blur();
    const at = h.at ?? (h.spot ? (await townSpots(h.code)).find((t) => t.name === h.spot)?.at : undefined);
    const code = h.at && getRegion(h.code)?.level === 0 ? (await locate(h.at[0], h.at[1], h.code).catch(() => null)) ?? h.code : h.code; // 도시는 그 나라의 어느 지역인지까지
    useSpot.setState(at ? { name: h.name.replace(/시$/, ""), at, region: code } : null, true);
    go({ region: code, tab: "map" }, { replace: true }); // 뒤로 가면 찾기 전 지도로
  };
  const been = (h: Hit) => (h.part ? 0 : visits.get(h.code)?.visits ?? 0);
  return (
    <div className="find-layer" role="search" aria-label="지역 찾기" onKeyDown={(e) => { if (e.key === "Escape") back(); }}>
      <button className="find-out" aria-label="닫기" tabIndex={-1} onClick={back} />
      <form className="find-bar" onSubmit={(e) => { e.preventDefault(); void pick(hits[0]); }}>
        <button type="button" onClick={back} aria-label="뒤로"><Back size={22} /></button>
        <input ref={input} type="text" enterKeyHint="search" autoFocus autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} placeholder="동네, 도시, 나라 이름" aria-label="지역 이름" />
        {q ? <button type="button" aria-label="지우기" onClick={() => { setQ(""); input.current?.focus(); }}><X size={18} /></button> : null}
      </form>
      {s.length < 2 ? (
        <div className="find-quick">{quick.map((n) => <button key={n} onClick={() => void pick(findRegions(n)[0])}>{n}</button>)}</div>
      ) : hits.length ? (
        <div className="find-card"><ul className="find-hits">
          {hits.map((h) => {
            const i = h.name.indexOf(q.trim()), n = been(h), land = h.code.slice(0, 2);
            return (
              <li key={h.key}><button onClick={() => void pick(h)}>
                {land === "KR" ? <i><Pin size={18} /></i> : <i style={{ backgroundImage: `url(flags/${land}.png)` }} />}
                <span><b>{i < 0 ? h.name : <>{h.name.slice(0, i)}<mark>{q.trim()}</mark>{h.name.slice(i + q.trim().length)}</>}</b><small>{h.sub}</small></span>
                {n > 0 && <em>{n}번 갔어요</em>}
              </button></li>
            );
          })}
        </ul></div>
      ) : ready && <p className="find-none">찾는 곳이 없어요.<br />가게 이름은 '쓰기'에서 찾을 수 있어요.</p>}
    </div>
  );
}
