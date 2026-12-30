// 지역 찾기: 이름을 치고 고르면 지도가 그곳으로 가서 선택됨. 가게 이름은 기록 쓰기와 추천에서 찾음
import { useEffect, useMemo, useState } from "react";
import { create } from "zustand";
import type { Visit } from "../data/repo";
import { callPref, shortPref, townsIn, ZONES } from "../geo/japan";
import { locate } from "../geo/locate";
import { cityOf, getRegion, levelLabel, loadCities, regionCaption, searchCities, searchRegions, shortSido, sidos, townSpots, type Spot } from "../geo/regions";
import { go } from "../lib/router";
import { PageBar } from "../ui/bits";

/** 찾은 도시나 섬의 자리. 그 지역을 보는 동안만 지도에 점으로 */
export const useSpot = create<(Spot & { region: string }) | null>(() => null);

type Hit = { key: string; name: string; sub: string; code: string; spot?: string; at?: Spot["at"]; part?: boolean }; // part: 지역의 일부라 다녀온 횟수를 말할 수 없음
const flat = (s: string) => s.replace(/\s+/g, "").toLowerCase();
/** 제주는 시 대신 여행 구역으로 들어감 */
const JEJU: Record<string, string> = { "KR-50110": "KR-50", "KR-50130": "KR-50S" };

export function findRegions(q: string): Hit[] {
  const s = flat(q), out: Hit[] = [];
  if (s.length < 2) return out;
  const has = (...names: string[]) => names.some((n) => flat(n).includes(s));
  const korea = (code: string) => { const r = getRegion(code)!; out.push({ key: code, code: JEJU[code] ?? code, name: r.name, sub: regionCaption(code) || levelLabel(code) }); };
  if ("독도".startsWith(s)) out.push({ key: "독도", name: "독도", sub: "경상북도 울릉군 울릉읍", code: "KR-47940", at: [131.8665, 37.2415], part: true });
  for (const r of sidos()) if (has(shortSido(r.name))) korea(r.code); // 충남, 경북
  for (const z of ZONES) {
    if (z.prefs.length > 1 && has(z.name)) out.push({ key: z.code, code: z.code, name: z.name, sub: "일본 · 지방" });
    for (const p of z.prefs) {
      const pref = getRegion(p)!.name, sub = `일본 · ${pref}`, towns = townsIn(p), found = towns.filter((t) => has(t));
      for (const t of found) out.push({ key: p + t, code: p, name: t, sub, spot: t, part: t !== towns[0] });
      if (!found.length && has(callPref(p), pref, shortPref(pref))) out.push({ key: p, code: p, name: callPref(p), sub });
    }
  }
  for (const { code } of searchRegions(q, 40)) {
    if (code.startsWith("JP-")) continue;
    const up = cityOf(code);
    if (up !== code && has(getRegion(up)!.name)) korea(up); // 수원 → 수원시와 그 안의 구
    korea(code);
  }
  for (const c of searchCities(q, 8)) {
    if (c.country === "KR" || !getRegion(c.country) || out.some((h) => (h.spot ?? h.name) === c.name.replace(/[시도]$/, "") && h.code?.startsWith(`${c.country}-`))) continue; // 위에 이미 나온 곳
    out.push({ key: c.country + c.en + c.lat, code: c.country, name: c.name, sub: `${getRegion(c.country)!.name} · ${c.en}`, at: [c.lng, c.lat], part: true });
  }
  // 이름이 꼭 맞는 곳, 그 이름으로 시작하는 곳, 나머지 순. 같으면 큰 지역부터
  const bare = (n: string) => flat(n).replace(/(특별자치시|특별자치도|특별시|광역시|[시군구읍면동도현])$/, "");
  const score = (h: Hit) => (flat(h.name) === s || bare(h.name) === s ? 0 : flat(h.name).startsWith(s) ? 10 : 20) + (h.at ? 2 : getRegion(h.code)?.level ?? 0);
  return out.filter((h, i) => out.findIndex((x) => x.key === h.key) === i).sort((a, b) => score(a) - score(b)).slice(0, 20);
}

export default function FindRegion({ visits }: { visits: Map<string, Visit> }) {
  const [q, setQ] = useState(""), [ready, setReady] = useState(false);
  useEffect(() => { void loadCities().then(() => setReady(true)); }, []);
  const hits = useMemo(() => findRegions(q), [q, ready]);
  const pick = async (h: Hit) => {
    const at = h.at ?? (h.spot ? (await townSpots(h.code)).find((t) => t.name === h.spot)?.at : undefined);
    const code = h.at && getRegion(h.code)?.level === 0 ? (await locate(h.at[0], h.at[1], h.code).catch(() => null)) ?? h.code : h.code; // 도시는 그 나라의 어느 지역인지까지
    useSpot.setState(at ? { name: h.name.replace(/시$/, ""), at, region: code } : null, true);
    go({ region: code, tab: "map" }, { replace: true }); // 뒤로 가면 찾기 전 지도로
  };
  const state = (h: Hit) => { const n = visits.get(h.code)?.visits ?? 0; return n ? (h.part ? "" : `${n}번 갔어요`) : "안 가 본 곳"; };
  return (
    <main className="page home-page" aria-label="지역 찾기">
      <div className="page-inner">
        <PageBar />
        <h1 className="page-title">어디를 볼까요?</h1>
        <p className="muted home-sub">동네나 도시, 나라 이름으로 찾아요.</p>
        <input className="input" type="search" enterKeyHint="search" autoFocus autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} placeholder="예: 보성, 나고야, 독도" aria-label="지역 이름" />
        {ready && flat(q).length > 1 && !hits.length && <p className="muted home-none">찾는 곳이 없어요. 가게 이름은 '쓰기'에서 찾을 수 있어요.</p>}
        <ul className="home-hits find-hits">
          {hits.map((h) => { const s = state(h); return <li key={h.key}><button onClick={() => void pick(h)}><b>{h.name}</b><span>{h.sub}</span>{s && <em className={s.endsWith("갔어요") ? "been" : undefined}>{s}</em>}</button></li>; })}
        </ul>
      </div>
    </main>
  );
}
