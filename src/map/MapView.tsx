import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import type { ExpressionSpecification, Map as MlMap, StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
// 워커를 한 파일로 번들해서 명시적으로 지정 (Vite 사전 번들링/빌드에서도 깨지지 않게)
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
maplibregl.setWorkerUrl(workerUrl);
import { childLayerUrl, cityOf, getRegion, guName, isPref, isWhole, loadGeo, mapPath, partsOf, townSpots, WORLD_URL, shortSido, type Spot } from "../geo/regions";
import { shadeStep, type Visit } from "../data/repo";
import { usePrefs } from "../lib/store";
import { catNow, catSrc } from "../lib/cats";
import { flagShape } from "./flagShapes";
import { callPref, known, shortPref, ZONES } from "../geo/japan";
import { clayAt, loadClay, tint, type Clay } from "./clay";
import "./map.css";

type Props = {
  region: string | null;
  visits: Map<string, Visit>;
  pick: boolean;
  selected: string[];
  bottomInset: number;
  topInset: number;
  theme: string; // 바뀌면 색 다시 칠함
  onTap: (code: string, opts: { drillable: boolean; inFocus: boolean }) => void;
  onBackground: () => void;
  onZoomTo?: (code: string | null) => void; // 나라 지도를 확 줄이면 세계(null)로, 세계를 늘리면 그 나라로
  pins?: { lng: number; lat: number; name: string; tripId: string }[];
  plans?: string[]; // 계획 지역 (연한 살구색)
  home?: { lat: number; lng: number } | null; // 내 집 표시
  onPin?: (tripId: string) => void;
  spot?: Spot | null; // 찾은 도시 자리: 점으로 표시하고 화면에 넣음
  cat?: string | null; // 냥이가 서 있을 곳 (가장 최근에 간 곳)
};

type LayerSpec = { key: string; url: string; depth: number; hide: string | null };

const OFM = "https://tiles.openfreemap.org/planet";

/* ---------- 국기 ---------- */
let flagColors: Record<string, string> | null = null;
/** 멀리 떨어진 섬까지 담으면 본토가 너무 작아지는 나라: 처음 보여 줄 범위 */
const MAIN: Record<string, [number, number, number, number]> = { FR: [-5.2, 41.2, 9.7, 51.2], ES: [-9.5, 35.8, 4.4, 43.9], EC: [-81.1, -5.1, -75.1, 1.6], JP: [127.2, 26.1, 145.9, 45.6], "JP:규슈": [128.6, 31, 132.1, 34.7], "JP-13": [139.56, 35.52, 139.93, 35.82] };
/** 나라를 화면에 맞출 때의 범위. 날짜변경선에 걸친 나라(미국·러시아 등)는 가운데만 */
const boxOf = (r: { code: string; bbox: [number, number, number, number]; center: [number, number] }): [number, number, number, number] => {
  const [w, s, e, n] = MAIN[r.code] ?? r.bbox;
  return e - w > 180 ? [r.center[0] - 30, s, r.center[0] + 30, n] : [w, s, e, n];
};
/** 일본 전체에서는 현 대신 지방 경계만 (scripts/build-japan.py) */
const EDGE = "geo/world/a1/JP-edge.json";
/** 딸린 섬이 같은 코드를 쓰는 나라(호주)는 맨 앞의 본토만 */
const mainland = (fs: GeoJSON.Feature[]) => fs.filter((f, i) => fs.findIndex((x) => x.properties!.code === f.properties!.code) === i);
const flagColorsReady = fetch("flags/colors.json").then((r) => r.json()).then((j) => { flagColors = j; }).catch(() => { flagColors = {}; });
/** 너무 어둡거나 밝은 대표색은 지도에서 잘 보이게 명도를 맞춤 */
function tame(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  let h = 0, s = 0, l = (mx + mn) / 2;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h /= 6;
  }
  l = Math.min(0.58, Math.max(0.42, l));
  s = Math.max(s, 0.55);
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, pp = 2 * l - q;
  const f = (t: number) => {
    t = (t + 1) % 1;
    return t < 1 / 6 ? pp + (q - pp) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? pp + (q - pp) * (2 / 3 - t) * 6 : pp;
  };
  [r, g, b] = [f(h + 1 / 3), f(h), f(h - 1 / 3)];
  return "#" + [r, g, b].map((x) => Math.round(x * 255).toString(16).padStart(2, "0")).join("");
}
function countryColor(iso: string | undefined | null): string | null {
  const c = iso && flagColors?.[iso];
  return c ? tame(c) : null;
}
/** 독도. 경계 자료에는 너무 작아서 빠져 있음. 전국·경북은 그림에 있고(scripts/add-dokdo.py), 다른 단계는 작은 그림 표시로 */
const DOKDO: [number, number] = [131.8665, 37.2415];
const STEP_OPACITY = [0, 0.35, 0.55, 0.75, 0.95];

function css(name: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** 이 단계에서 한 덩어리로 보일 땅: 시·도 안에서는 구 대신 시, 시 안에서는 구 */
const unitOf = (layer: string) => (isWhole(layer) ? (c: string) => c : cityOf);

const NEAR = "near"; // 지금 보는 곳 둘레의 시·군·구
/** 둘레에서 한 덩어리로 볼 땅: 시, 일본은 현 */
const nearUnit = (c: string) => (c.startsWith("JP") ? c : cityOf(c));
/** 우리나라 시·도나 시·군·구를 볼 때: 둘레에 걸친 시·도들의 시·군·구 경계 (지금 보는 곳은 뺌). 일본 지방을 볼 때는 둘레의 현 */
async function nearOf(region: string | null): Promise<GeoJSON.FeatureCollection | null> {
  const r = getRegion(region);
  const path = r ? mapPath(r.code) : [], zone = path.find((c) => c.startsWith("JP:"));
  if (!r || !(zone || /^KR-/.test(r.code))) return null;
  const own = new Set(!zone ? path : path.length < 3 ? partsOf(zone) : [path[2]]), [w, s, e, n] = r.bbox, x = (e - w) * .6, y = (n - s) * .6;
  const over = (b: number[]) => b[0] < e + x && b[2] > w - x && b[1] < n + y && b[3] > s - y;
  const sido = zone ? [] : (await loadGeo(childLayerUrl("KR")!)).features.map((f) => f.properties!.code as string).filter((c) => over(getRegion(c)!.bbox) && !(path.length === 2 && own.has(c)));
  const all = zone ? (await loadGeo(childLayerUrl("JP")!)).features : (await Promise.all(sido.map((c) => loadGeo(childLayerUrl(c)!)))).flatMap((g) => g.features);
  const features = all.filter((f) => !own.has(f.properties!.code) && !own.has(cityOf(f.properties!.code)) && over(getRegion(f.properties!.code)?.bbox ?? [0, 0, 0, 0]));
  return features.length ? { type: "FeatureCollection", features } : null; // 제주는 둘레가 바다
}

/** 입체 땅 둘레의 테두리와 그림자 */
function edgeOf(c: Clay, color: string, shade: string) {
  if (c.edge?.color === color) return c.edge.canvas;
  const to = Object.assign(document.createElement("canvas"), { width: c.canvas.width, height: c.canvas.height }), x = to.getContext("2d")!, R = c.canvas.width / 150;
  const one = Object.assign(document.createElement("canvas"), { width: to.width, height: to.height }), y = one.getContext("2d")!;
  // 그림에 든 옅은 그림자는 빼고 땅만
  const d = new ImageData(new Uint8ClampedArray(c.art.data), to.width, to.height); for (let i = 3; i < d.data.length; i += 4) d.data[i] = d.data[i] > 235 ? 255 : 0;
  y.putImageData(d, 0, 0); y.globalCompositeOperation = "source-in"; y.fillStyle = color; y.fillRect(0, 0, to.width, to.height);
  x.shadowColor = shade; x.shadowBlur = R * 5; x.shadowOffsetY = R * 2; x.drawImage(one, 0, 0); x.shadowColor = "transparent";
  for (let k = 0; k < 24; k++) x.drawImage(one, Math.cos(k * Math.PI / 12) * R, Math.sin(k * Math.PI / 12) * R);
  c.edge = { color, canvas: to };
  return to;
}

/** 현재 지역까지의 경로에서 보여 줄 경계 레이어 목록 */
function layersFor(region: string | null): LayerSpec[] {
  const out: LayerSpec[] = [{ key: "world", url: WORLD_URL, depth: 0, hide: null }];
  if (!region) return out;
  const path = mapPath(region);
  for (const c of path) {
    const url = childLayerUrl(c);
    if (!url) break;
    out[out.length - 1].hide = c; // 상위 레이어에서 이 지역은 하위 레이어가 덮으므로 숨김
    out.push({ key: c, url, depth: out.length, hide: null });
  }
  return out;
}

const baseStyle = (): StyleSpecification => ({
  version: 8,
  sources: {},
  layers: [{ id: "bg", type: "background", paint: { "background-color": css("--map-water") } }],
});

/** 동 단계 확대 시에만 보이는 길·물 (OpenFreeMap). 지도가 뜬 뒤에 붙여서, 연결이 안 돼도 지도는 그대로 동작 */
function addStreets(m: MlMap) {
  m.addSource("ofm", { type: "vector", url: OFM, attribution: "© OpenFreeMap © OpenMapTiles © OpenStreetMap" });
  m.addLayer({
    id: "ofm-water", type: "fill", source: "ofm", "source-layer": "water", minzoom: 11,
    paint: { "fill-color": css("--map-water"), "fill-opacity": ["interpolate", ["linear"], ["zoom"], 11, 0, 12.5, 0.85] },
  });
  m.addLayer({
    id: "ofm-roads", type: "line", source: "ofm", "source-layer": "transportation", minzoom: 12,
    filter: ["in", ["get", "class"], ["literal", ["motorway", "trunk", "primary", "secondary", "tertiary", "minor", "service"]]],
    paint: {
      "line-color": css("--map-line"),
      "line-opacity": ["interpolate", ["linear"], ["zoom"], 12, 0, 13.5, 0.9],
      "line-width": ["interpolate", ["exponential", 1.6], ["zoom"], 12, ["match", ["get", "class"], ["motorway", "trunk", "primary"], 1.6, 0.5], 17, ["match", ["get", "class"], ["motorway", "trunk", "primary"], 9, ["secondary", "tertiary"], 6, 3]],
    },
  });
}

/** 지금 지도를 사진처럼 떠서 위에 겹치고 서서히 지움 → 다음 지도가 스며들듯 나옴. 그동안 지도를 따라 같이 커지고 작아짐 */
const melt = (m: MlMap) => new Promise<void>((done) => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return done();
  m.once("render", () => {
    const src = m.getCanvas(), g = document.createElement("canvas"), c = m.getCenter(), z = m.getZoom(), box = m.getContainer();
    g.width = src.width; g.height = src.height;
    g.getContext("2d")!.drawImage(src, 0, 0);
    g.className = "map-melt";
    const follow = () => { const p = m.project(c); g.style.transform = `translate(${p.x - box.clientWidth / 2}px, ${p.y - box.clientHeight / 2}px) scale(${2 ** (m.getZoom() - z)})`; };
    src.after(g);
    m.on("render", follow);
    box.classList.add("melting");
    setTimeout(() => { m.off("render", follow); g.remove(); if (!box.querySelector(".map-melt")) box.classList.remove("melting"); }, 360);
    done();
  });
  m.triggerRepaint();
});

export default function MapView(p: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const ready = useRef<Promise<void> | null>(null);
  const active = useRef<LayerSpec[]>([]);
  const labels = useRef<maplibregl.Marker[]>([]);
  const near = useRef<GeoJSON.FeatureCollection | null>(null), nearNames = useRef<maplibregl.Marker[]>([]), inner = useRef<GeoJSON.Feature[]>([]);
  const homeMarker = useRef<maplibregl.Marker | null>(null);
  const worldGeo = useRef<Map<string, { geom: GeoJSON.Geometry; at: [number, number] | null }>>(new Map());
  const clay = useRef<Awaited<ReturnType<typeof loadClay>>>(null); // 지금 단계의 입체 지도
  const flagLayers = useRef<Map<string, number>>(new Map()); // 레이어 id → 투명도
  const props = useRef(p);
  props.current = p;
  const look = usePrefs((s) => s.cat);

  const hand = useRef<{ z0: number; down: boolean; wheel?: boolean; to?: string | null } | null>(null); // 두 손가락(또는 바퀴)으로 확대·축소하는 중
  const glide = useRef<{ to: string | null; until: number; stay?: boolean } | null>(null); // 손으로 넘어간 곳. 되튀지 않게 가던 쪽으로만 움직임
  const shown = useRef<string | null | undefined>(undefined); // 지금 그려진 지역
  const fit = useRef(-9); // 지금 지도가 화면에 꼭 맞을 때의 배율

  // ---------- 생성 ----------
  useEffect(() => {
    const m = new maplibregl.Map({
      container: el.current!,
      style: baseStyle(),
      center: [127.8, 36.3],
      zoom: 5,
      minZoom: -0.4,
      // 세로로 긴 폰에서도 온 세계가 한눈에 들어올 만큼 작아지게 (기본값은 지도 높이가 화면을 꽉 채워야 해서 반쪽만 보임)
      transformConstrain: (c, z) => ({ center: new maplibregl.LngLat(c.lng, Math.max(-70, Math.min(80, c.lat))), zoom: Math.max(-0.4, Math.min(17.5, z)) }),
      maxZoom: 17.5,
      attributionControl: { compact: true },
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      fadeDuration: 0,
      validateStyle: false,
    });
    m.touchZoomRotate.disableRotation();
    map.current = m;
    ready.current = new Promise((res) => m.once("load", () => { addStreets(m); res(); }));
    m.on("error", (e) => {
      // 배경 타일(OpenFreeMap)이 안 되면 경계만으로 계속 동작
      if (String(e.error?.message ?? "").includes("openfreemap") || (e as any).sourceId === "ofm") return;
      console.warn(e.error);
    });

    m.on("click", (e) => {
      const seen = clay.current && clayAt(clay.current, e.lngLat.lng, e.lngLat.lat);
      if (seen) return props.current.onTap(cityOf(seen), { drillable: !!childLayerUrl(cityOf(seen)), inFocus: true });
      const ids = active.current.map((l) => `fill-${l.key}`).filter((id) => m.getLayer(id));
      const by = m.getLayer("fill-near") && !m.queryRenderedFeatures(e.point, { layers: [ids.at(-1)!] }).length && m.queryRenderedFeatures(e.point, { layers: ["fill-near"] })[0];
      if (by) { const c = nearUnit(by.properties.code); return props.current.onTap(c, { drillable: !!childLayerUrl(c), inFocus: false }); }
      const hits = m.queryRenderedFeatures(e.point, { layers: ids });
      if (!hits.length) return props.current.onBackground();
      // 가장 깊은 레이어의 지역을 고름
      const depthOf = (id: string) => active.current.find((l) => `fill-${l.key}` === id)?.depth ?? 0;
      hits.sort((a, b) => depthOf(b.layer.id) - depthOf(a.layer.id));
      const f = hits[0];
      const code = unitOf(f.layer.id.slice(5))(f.properties.code as string);
      const deepest = depthOf(f.layer.id) === active.current.length - 1;
      props.current.onTap(code, { drillable: !!childLayerUrl(code), inFocus: deepest });
    });
    // 처음 크기의 반보다 작게 줄이면 세계로, 세계에서 늘리면 손가락 가운데의 나라로.
    // 손을 떼기 전에 바뀌고 지도는 계속 손을 따라감. 도로 오므리면 도로 바뀜
    let mid = new maplibregl.Point(0, 0);
    /** 그 자리가 지금 나라가 아니라 옆의 다녀온 나라(또는 우리나라)이면 그 나라 */
    const beside = (now: string, at: maplibregl.Point) => {
      const [mine, side] = [[`fill-${now}`], ["fill-world"]].map((ids) => m.queryRenderedFeatures(at, { layers: ids.filter((id) => m.getLayer(id)) })[0]);
      const c = !mine && side ? unitOf("world")(side.properties.code as string) : now;
      return c !== now && (c === "KR" || props.current.visits.has(c)) ? c : null;
    };
    // 한 손가락으로 밀어서 옆 나라가 보이는 곳 한가운데에 오면 그 나라를 펼침 (자리와 크기는 그대로)
    let looked = 0;
    m.on("drag", () => {
      const { region, pick, topInset, bottomInset, onZoomTo } = props.current, box = m.getContainer();
      if (pick || hand.current || !region || shown.current !== region || getRegion(region)?.level !== 0 || performance.now() - looked < 80) return;
      looked = performance.now();
      const c = beside(region, new maplibregl.Point(box.clientWidth / 2, (topInset + box.clientHeight - bottomInset) / 2));
      if (!c) return;
      glide.current = { to: c, until: performance.now() + 4000, stay: true };
      onZoomTo?.(c);
    });
    const turn = () => {
      const g = hand.current, { region, pick, visits, onZoomTo } = props.current, z = m.getZoom();
      if (!g || pick) return;
      const now = g.to === undefined ? region : g.to, moved = z - g.z0;
      const change = (to: string | null) => { g.to = to; g.z0 = z; glide.current = { to, until: performance.now() + 900 }; onZoomTo?.(to); };
      if (now) {
        if (getRegion(now)?.level !== 0) return;
        if (moved < -.3 && z < fit.current - 1) return change(null);
        // 옆 나라 위에서 늘리면 그 나라로. 우리나라와 다녀온 나라만 (강원도를 보려다 북한이 펼쳐지지 않게)
        if (moved < .3 || shown.current !== now) return;
        const c = beside(now, mid);
        if (c) change(c);
        return;
      }
      if (moved < .3 || z < fit.current + .8) return;
      // 우리나라와 다녀온 나라는 근처만 짚어도, 나머지는 짚은 땅으로
      const far = ([, w]: [string, { at: [number, number] | null }]) => w.at ? m.project(w.at).dist(mid) : 999;
      const near = [...worldGeo.current].filter((w) => (w[0] === "KR" || visits.has(w[0])) && far(w) < 40).sort((a, b) => far(a) - far(b))[0]?.[0];
      const hit = near ? null : m.queryRenderedFeatures(mid, { layers: ["fill-world"].filter((id) => m.getLayer(id)) })[0];
      const to = getRegion(near ?? (hit && unitOf("world")(hit.properties.code as string)));
      if (to && z > (m.cameraForBounds(boxOf(to), { padding: 20 })?.zoom ?? 99) - (g.down ? 2.5 : near ? 3.6 : 2.5)) change(to.code);
    };
    // 손을 떼면 남은 만큼만 스르르 (새 지도가 아직이면 다 그린 뒤에)
    const rest = () => requestAnimationFrame(() => {
      const g = hand.current;
      if (!g || g.down) return;
      turn();
      if (g.to !== undefined) { hand.current = null; if (glide.current) glide.current.until = performance.now() + 900; if (shown.current === g.to) fly(); }
      else if (!m.isZooming()) hand.current = null;
    });
    const lift = (e: maplibregl.MapTouchEvent) => { if (hand.current && e.originalEvent.touches.length < 2) { hand.current.down = false; setTimeout(rest, 80); } };
    m.on("touchstart", (e) => { if (e.points.length === 2) { mid = e.point; hand.current = { z0: m.getZoom(), down: true }; } });
    m.on("touchmove", (e) => { if (e.points.length > 1) mid = e.point; });
    m.on("touchend", lift);
    m.on("touchcancel", lift);
    m.on("wheel", (e) => {
      const r = m.getContainer().getBoundingClientRect();
      mid = new maplibregl.Point(e.originalEvent.clientX - r.left, e.originalEvent.clientY - r.top);
      hand.current ??= { z0: m.getZoom(), down: true, wheel: true };
    });
    m.on("zoom", () => { turn(); if (hand.current?.to !== undefined && !hand.current.down) rest(); });
    m.on("zoomend", () => { if (hand.current?.wheel) hand.current.down = false; rest(); });
    m.on("mousemove", (e) => {
      const ids = active.current.map((l) => `fill-${l.key}`).filter((id) => m.getLayer(id));
      m.getCanvas().style.cursor = m.queryRenderedFeatures(e.point, { layers: ids }).length ? "pointer" : "";
    });
    return () => m.remove();
  }, []);

  // ---------- 지역이 바뀌면: 레이어 교체 + 카메라 이동 ----------
  useEffect(() => {
    let cancelled = false;
    (async () => {
      await ready.current;
      await flagColorsReady;
      const m = map.current!;
      const want = layersFor(p.region);
      const deep = want[want.length - 1].key;
      const [towns, around, datas, art] = await Promise.all([isPref(p.region) ? townSpots(p.region!).catch(() => []) : [], nearOf(p.region), Promise.all(want.map(async (l) => {
        const g = await loadGeo(l.url);
        return isWhole(l.key) ? { ...g, features: g.features.filter((f) => partsOf(l.key).includes(f.properties!.code)) } : g;
      })), loadClay(deep)]);
      if (cancelled) return;
      if (glide.current?.to !== p.region) glide.current = null;
      if (shown.current !== undefined && shown.current !== p.region) await melt(m);
      if (cancelled) return;
      shown.current = p.region;

      // 필요 없는 레이어 제거
      for (const l of active.current) {
        if (!want.some((w) => w.key === l.key)) {
          for (const id of [`sel-${l.key}`, `plan-${l.key}`, `line-${l.key}`, `fill-${l.key}`, `rim-${l.key}`, `shade-${l.key}`]) if (m.getLayer(id)) m.removeLayer(id);
          if (m.getSource(`src-${l.key}`)) m.removeSource(`src-${l.key}`);
          if (l.key === "JP" && m.getSource("edge-JP")) m.removeSource("edge-JP");
        }
      }
      // 새 레이어 추가 (길 레이어 아래로)
      want.forEach((l, i) => {
        if (m.getSource(`src-${l.key}`)) return;
        m.addSource(`src-${l.key}`, { type: "geojson", data: datas[i], promoteId: "code" });
        // 땅 아래에 깔리는 흰 테두리와 그림자 → 도톰한 땅
        const round = { "line-join": "round", "line-cap": "round" } as const;
        m.addLayer({ id: `shade-${l.key}`, type: "line", source: `src-${l.key}`, layout: round, paint: { "line-width": l.key === "JP" ? 5 : 9, "line-translate": [0, l.key === "JP" ? 4 : 5] } }, "ofm-water");
        m.addLayer({ id: `rim-${l.key}`, type: "line", source: `src-${l.key}`, layout: round, paint: { "line-width": l.key === "JP" ? 4 : 8 } }, "ofm-water");
        m.addLayer({ id: `fill-${l.key}`, type: "fill", source: `src-${l.key}`, paint: {} }, "ofm-water");
        if (l.key === "JP") m.addSource("edge-JP", { type: "geojson", data: { type: "FeatureCollection", features: [] } }), void loadGeo(EDGE).then((d) => m.getSource<maplibregl.GeoJSONSource>("edge-JP")?.setData(d)).catch(() => {});
        m.addLayer({ id: `line-${l.key}`, type: "line", source: l.key === "JP" ? "edge-JP" : `src-${l.key}`, layout: round, paint: {} }, "ofm-water");
        m.addLayer({ id: `plan-${l.key}`, type: "line", source: `src-${l.key}`, paint: { "line-dasharray": [2, 1.5] } });
        m.addLayer({ id: `sel-${l.key}`, type: "line", source: `src-${l.key}`, layout: { "line-join": "round" }, paint: {} });
      });
      // 깊이 순서 유지
      for (const l of want) {
        for (const k of ["shade", "rim", "fill"]) m.moveLayer(`${k}-${l.key}`, "ofm-water");
        if (l.key === "world") for (const id of flagLayers.current.keys()) m.moveLayer(id, "ofm-water");
        m.moveLayer(`line-${l.key}`, "ofm-water");
      }
      for (const l of want) { m.moveLayer(`plan-${l.key}`); m.moveLayer(`sel-${l.key}`); }
      for (const id of ["line-near", "fill-near"]) if (m.getLayer(id)) m.removeLayer(id);
      if (m.getSource(NEAR)) m.removeSource(NEAR);
      near.current = around;
      inner.current = datas.at(-1)!.features;
      if (around) {
        m.addSource(NEAR, { type: "geojson", data: around });
        m.addLayer({ id: "fill-near", type: "fill", source: NEAR, paint: {} }, `shade-${deep}`);
        m.addLayer({ id: "line-near", type: "line", source: NEAR, layout: { "line-join": "round" }, paint: { "line-width": 1.2 } }, `shade-${deep}`);
      }
      active.current = want;
      clay.current = art;
      for (const id of ["clay", "edge"]) if (m.getLayer(id)) { m.removeLayer(id); m.removeSource(id); }
      worldGeo.current = new Map(mainland(datas[0].features).map((f) => [f.properties!.code as string, {
        geom: f.geometry, at: f.properties!.lx != null ? [f.properties!.lx, f.properties!.ly] as [number, number] : null,
      }]));
      paint();
      const own = deep.startsWith("JP-") ? new Set([callPref(deep), ...inner.current.map((f) => (f.properties!.name as string).replace(/[시정촌]$/, ""))]) : null;
      if (own) towns.splice(0, towns.length, ...towns.filter((t) => !own.has(t.name))); // 땅에 이미 이름이 있는 도시는 점을 안 찍음
      dots.current = p.spot && p.spot.name !== "독도" && !towns.some((t) => t.name === p.spot!.name) ? [p.spot, ...towns] : towns;
      placeLabels(want, datas);
      fly();
    })().catch((e) => console.error("map layers", e));
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.region, p.spot]);

  // 세계 지도를 보는 중에 기록이 들어오거나 새 나라가 생기면 그 나라까지 보이게
  const abroad = [...p.visits.keys()].filter((c) => getRegion(c)?.level === 0).sort().join();
  useEffect(() => { if (!props.current.region && labelData.current.length && active.current.length === 1) fly(); }, [abroad]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- 색칠 다시 ----------
  useEffect(() => {
    ready.current?.then(() => flagColorsReady).then(() => { paint(); refreshLabels(); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.visits, p.selected, p.pick, p.theme, p.plans, look]);
  useEffect(() => { if (labels.current.length) refreshLabels(); }, [p.cat]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    ready.current?.then(() => {
      const m = map.current!;
      m.setPaintProperty("bg", "background-color", css("--map-water"));
      m.setPaintProperty("ofm-water", "fill-color", css("--map-water"));
      m.setPaintProperty("ofm-roads", "line-color", css("--map-line"));
    });
  }, [p.theme]);

  // 시트 높이가 바뀌면 카메라 여백 다시
  const lastInset = useRef(p.bottomInset);
  useEffect(() => {
    if (Math.abs(lastInset.current - p.bottomInset) < 20) return;
    lastInset.current = p.bottomInset;
    if (gliding()) return; // 넘어가는 중에 딸려 바뀐 것
    ready.current?.then(() => fly());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.bottomInset]);

  function fly() {
    const m = map.current!;
    const { region, bottomInset, topInset } = props.current;
    const r = getRegion(region);
    const h = m.getContainer().clientHeight;
    const pad = { top: topInset + 16, bottom: Math.min(bottomInset + 16, h * 0.6), left: near.current || props.current.spot ? 44 : 20, right: near.current || props.current.spot ? 44 : 20 };
    // padding을 카메라에 누적시키지 않도록 매번 0으로 되돌린 뒤 이동
    m.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
    if (!r) {
      // 다녀온 나라 배지가 모두 보이게: 가장 넓게 빈 경도를 뺀 나머지
      const at = [...worldGeo.current].filter(([c, w]) => w.at && (c === "KR" || props.current.visits.has(c))).map(([, w]) => w.at!);
      if (at.length > 1) {
        const x = at.map((a) => a[0]).sort((a, b) => a - b), y = at.map((a) => a[1]);
        const gap = x.map((v, i) => (i + 1 < x.length ? x[i + 1] : x[0] + 360) - v), g = gap.indexOf(Math.max(...gap));
        const w = x[(g + 1) % x.length], e = x[g] < w ? x[g] + 360 : x[g];
        const side = { left: 34, right: 34, top: pad.top + 20, bottom: pad.bottom + 20 };
        const box: [number, number, number, number] = [w, Math.min(...y), e, Math.max(...y)], to = { padding: side, maxZoom: 1.6 };
        fit.current = m.cameraForBounds(box, to)?.zoom ?? 0;
        move(m.cameraForBounds(box, to), () => m.fitBounds(box, { ...to, duration: 700 }));
        return;
      }
      fit.current = m.getContainer().clientWidth < 600 ? 0.8 : 1.6;
      const c = { center: [127, 28] as [number, number], zoom: fit.current };
      move(c, () => m.easeTo({ ...c, duration: 700 }));
      return;
    }
    let [w, s, e, n] = boxOf(r);
    const art = clay.current;
    if (art?.far) [[w, n], , [e, s]] = art.at; // 먼 섬까지 다 넣으면 본토가 너무 작아짐
    const spot = props.current.spot?.at;
    if (spot) [w, s, e, n] = [Math.min(w, spot[0]), Math.min(s, spot[1]), Math.max(e, spot[0]), Math.max(n, spot[1])]; // 독도처럼 지역 범위 밖에 있는 곳도 보이게
    if (region === "KR") s = 33.1; // 나라 범위에 제주가 빠져 있어서 넣음
    const to = { padding: pad, maxZoom: r.level >= 3 ? 15.5 : 13 };
    const cam = m.cameraForBounds([[w, s], [e, n]], to);
    fit.current = cam?.zoom ?? -9;
    move(cam, () => m.fitBounds([[w, s], [e, n]], { ...to, duration: 750 }));
  }
  const gliding = () => !!glide.current && performance.now() < glide.current.until;
  /** 손으로 넘어왔으면 손이 가던 쪽으로만 스르르 멈추고(지나쳤으면 그 자리), 아니면 평소처럼 날아감 */
  function move(cam: maplibregl.CenterZoomBearing | undefined, usual: () => void) {
    if (hand.current?.down) return; // 아직 손이 잡고 있음
    if (!gliding() || !cam) return usual();
    if (glide.current!.stay) return; // 밀어서 온 것: 밀던 자리 그대로
    const m = map.current!, gap = (cam.zoom ?? 0) - m.getZoom();
    if (glide.current!.to ? gap < .05 : gap > -.05) return;
    m.easeTo({ center: cam.center, zoom: cam.zoom, duration: Math.min(700, 380 + Math.abs(gap) * 110), easing: (t) => 1 - (1 - t) ** 3 });
  }

  /** 세계 단계 나라 모양 국기 이미지들을 원하는 목록에 맞춤 */
  function syncFlags(want: Map<string, number>) {
    const m = map.current!;
    for (const [id] of flagLayers.current) {
      const code = id.slice(5);
      if (!want.has(code)) {
        if (m.getLayer(id)) m.removeLayer(id);
        if (m.getSource(id)) m.removeSource(id);
        flagLayers.current.delete(id);
      }
    }
    for (const [code, op] of want) {
      const id = `flag-${code}`;
      if (m.getLayer(id)) { m.setPaintProperty(id, "raster-opacity", op); flagLayers.current.set(id, op); continue; }
      const w = worldGeo.current.get(code);
      if (!w) continue;
      flagLayers.current.set(id, op);
      void flagShape(code, w.geom, countryColor(code) ?? css("--primary"), w.at).then((sh) => {
        const cur = flagLayers.current.get(id);
        if (!sh || cur === undefined || m.getSource(id) || !m.getLayer("line-world")) return;
        m.addSource(id, { type: "image", url: sh.url, coordinates: sh.coordinates });
        m.addLayer({ id, type: "raster", source: id, paint: { "raster-opacity": cur, "raster-fade-duration": 0 } }, "line-world");
      });
    }
  }

  function paint() {
    const m = map.current!;
    const { visits, selected, pick, region } = props.current;
    const fallback = ["", css("--v1"), css("--v2"), css("--v3"), css("--v4")];
    const lineC = css("--map-line");
    // 고른 곳과 계획한 곳은 빨간 선 대신 땅 색으로 (선은 둥근 땅과 어긋나고 눈에 거슬림)
    const n = active.current.length, unit = unitOf(active.current[n - 1]?.key ?? ""), all = (l: string[]) => l.flatMap((c) => partsOf(unit(c)));
    const picked = pick ? all(selected) : [];
    const planned = pick ? [] : all(props.current.plans ?? []);
    const shade = (c: string) => picked.includes(c) ? css("--pick") : fallback[shadeStep(visits.get(unit(c))?.visits ?? 0)] || (planned.includes(c) ? css("--plan") : "");
    const lit = (v: unknown) => ["literal", v] as unknown as ExpressionSpecification;

    // 입체 지도가 있는 단계: 점토 그림에 색을 입혀 덮고, 아래 평면 지도는 누르는 자리로만 씀
    const art = clay.current;
    // 색이 그대로면 다시 칠하지 않음 (메뉴를 누를 때마다 온 지도를 칠하느라 멈칫했음)
    const mine = (c: string) => visits.has(unit(c)) && !picked.includes(c);
    const look = art ? css("--clay-base") + art.codes.map((c) => (shade(c) || css("--map-land")) + +mine(c)).join() : "";
    if (art && !(m.getLayer("clay") && art.look === look)) {
      if (art.look !== look) tint(art, (c) => shade(c) || css("--map-land"), css("--clay-base"), mine, unit);
      art.look = look;
      if (m.getLayer("clay")) { m.removeLayer("clay"); m.removeSource("clay"); }
      if (m.getLayer("edge")) { m.removeLayer("edge"); m.removeSource("edge"); }
      if (art.key !== "KR") { m.addSource("edge", { type: "canvas", canvas: edgeOf(art, css("--map-edge"), css("--map-edge-shade")), animate: false, coordinates: art.at }); m.addLayer({ id: "edge", type: "raster", source: "edge", paint: { "raster-fade-duration": 0 } }, "ofm-water"); }
      m.addSource("clay", { type: "canvas", canvas: art.canvas, animate: false, coordinates: art.at });
      m.addLayer({ id: "clay", type: "raster", source: "clay", paint: { "raster-fade-duration": 0 } }, "ofm-water");
    }
    // 입체 그림에 못 넣은 먼 섬(백령도 등)은 평면으로
    if (m.getSource("far")) { m.removeLayer("far-rim"); m.removeLayer("far"); m.removeSource("far"); }
    if (art?.far) {
      m.addSource("far", { type: "geojson", data: art.far });
      m.addLayer({ id: "far-rim", type: "line", source: "far", layout: { "line-join": "round" }, paint: { "line-width": 8, "line-color": lineC } }, "ofm-water");
      const col = new Map(art.far.features.map((f) => [f.properties!.code as string, shade(f.properties!.code) || css("--map-land")]));
      m.addLayer({ id: "far", type: "fill", source: "far", paint: { "fill-color": ["match", ["get", "code"], ...[...col].flat(), css("--map-land")] as unknown as ExpressionSpecification } }, "ofm-water");
    }

    if (near.current && m.getLayer("fill-near")) {
      const been = near.current.features.map((f) => f.properties!.code as string).filter((c) => visits.has(c) || visits.has(nearUnit(c)));
      m.setPaintProperty("fill-near", "fill-color", been.length ? ["match", ["get", "code"], been, css("--map-far-v"), css("--map-far")] : css("--map-far"));
      m.setPaintProperty("line-near", "line-color", lineC);
    }
    active.current.forEach((l, i) => {
      const isDeep = i === n - 1;
      // 군까지만 기록했으면 안쪽 동네는 아주 연하게
      const land = css(!isDeep ? "--map-far" : ((isWhole(l.key) && !l.key.startsWith("JP")) || /^KR-\d{2}(\d{3}|[A-Z])$/.test(l.key)) && visits.has(l.key) || (l.key.startsWith("JP-") && visits.has(l.key) && ![...visits.keys()].some((c) => c !== l.key && (cityOf(c) === l.key || (isPref(l.key) && c.startsWith(l.key))))) ? "--v0" : "--map-land");
      const colorPairs: string[] = [];
      const opPairs: (string | number)[] = [];
      const flagOp: (string | number)[] = [];
      const parts = (c: string) => (isWhole(l.key) ? [c] : isWhole(c) ? [c, ...partsOf(c)] : cityOf(c) === c ? [c] : []); // 시를 다녀왔으면 구를 모두
      for (const [code, v] of [...visits].flatMap(([c, v]) => parts(c).map((x) => [x, v] as const))) {
        const s = shadeStep(v.visits);
        if (!s || (art && code === l.hide) || (isDeep && picked.includes(code))) continue;
        if (l.key === "world" && isDeep) {
          // 세계 단계: 나라 모양 국기 (국기가 없으면 단계색). 아래엔 대표색을 깔아 본토 밖 섬도 칠해지게
          const c = code.length === 2 && flagColors?.[code] ? countryColor(code) : null;
          if (c) {
            flagOp.push(code, Math.min(1, STEP_OPACITY[s] + 0.05));
          }
          colorPairs.push(code, c ?? fallback[s]);
          opPairs.push(code, c ? STEP_OPACITY[s] : 0.92);
        } else {
          // 나라 안: 간 땅은 민트 (많이 갈수록 진하게)
          colorPairs.push(code, isDeep ? fallback[s] : css("--map-far-v"));
          opPairs.push(code, 1);
        }
      }
      if (isDeep) for (const c of new Set([...picked, ...planned])) if (!colorPairs.includes(c)) { colorPairs.push(c, shade(c)); opPairs.push(c, 1); }
      const color = colorPairs.length ? (["match", ["get", "code"], ...colorPairs, land] as unknown as ExpressionSpecification) : land;
      const opacity = opPairs.length ? (["match", ["get", "code"], ...opPairs, 1] as unknown as ExpressionSpecification) : 1;
      const hideFilter: ExpressionSpecification | null = l.hide ? ["!", ["in", ["get", "code"], lit([l.hide, ...partsOf(l.hide)])]] : null;
      for (const id of [`shade-${l.key}`, `rim-${l.key}`, `fill-${l.key}`, `line-${l.key}`]) m.setFilter(id, hideFilter);
      if (art && i === n - 2 && l.key !== "world") m.setFilter(`fill-${l.key}`, null); // 둥글게 편 입체 땅 가장자리로 바다색이 비치지 않게 바탕을 깔아 둠
      const thick = isDeep && l.key !== "world" && !art ? 1 : 0;
      const ring = /^(KR|JP)-/.test(l.key); // 우리나라 안에서는 지금 보는 곳에 테두리를 둘러 둘레와 구분
      m.setPaintProperty(`shade-${l.key}`, "line-color", css(ring ? "--map-edge" : "--map-shade"));
      if (ring) { m.setPaintProperty(`shade-${l.key}`, "line-width", 11); m.setPaintProperty(`shade-${l.key}`, "line-translate", [0, 1.5]); }
      m.setPaintProperty(`rim-${l.key}`, "line-color", l.key === "JP" ? ["match", ["get", "code"], "JP-47", shade("JP-47") || lineC, lineC] : lineC); // 오키나와는 작아서 테두리까지 칠해야 보임
      for (const k of ["shade", "rim"]) m.setPaintProperty(`${k}-${l.key}`, "line-opacity", thick);
      m.setPaintProperty(`fill-${l.key}`, "fill-color", color);
      m.setPaintProperty(`fill-${l.key}`, "fill-opacity", opacity);
      m.setPaintProperty(`line-${l.key}`, "line-color", lineC);
      m.setPaintProperty(`line-${l.key}`, "line-width", isDeep ? 1.8 : 0.7);
      // 바로 위 단계만 경계선을 보여 줌 (더 위 단계는 단순화가 거칠어서 확대하면 지저분함)
      m.setPaintProperty(`line-${l.key}`, "line-opacity", i >= n - 2 && !(isDeep && art) ? 1 : 0);
      if (isDeep && art) m.setPaintProperty(`fill-${l.key}`, "fill-opacity", 0);

      if (l.key === "world") {
        const want = new Map<string, number>();
        for (let k = 0; k < flagOp.length; k += 2) if (flagOp[k] !== l.hide) want.set(flagOp[k] as string, flagOp[k + 1] as number);
        syncFlags(want);
      }

      // 계획한 나라 점선
      m.setFilter(`plan-${l.key}`, ["in", ["get", "code"], lit(l.key === "world" ? planned.filter((c) => c !== l.hide) : [])]);
      m.setPaintProperty(`plan-${l.key}`, "line-color", css("--pick-line"));
      m.setPaintProperty(`plan-${l.key}`, "line-width", 1.5);

      // 선택(여러 곳 선택 모드) + 현재 지역 테두리
      const sel = l.key === "world" ? picked : []; // 나라는 국기에 가려서 선으로도 표시
      const focus = region && !childLayerUrl(region) ? [region] : [];
      m.setFilter(`sel-${l.key}`, ["in", ["get", "code"], lit([...sel, ...focus])]);
      m.setPaintProperty(`sel-${l.key}`, "line-color", ["case", ["in", ["get", "code"], lit(sel)], css("--pick-line"), css("--v4")]);
      m.setPaintProperty(`sel-${l.key}`, "line-width", ["case", ["in", ["get", "code"], lit(sel)], 2, 2.5]);
      m.setPaintProperty(`sel-${l.key}`, "line-dasharray", [1, 0]);
    });
  }

  // ---------- 라벨 (HTML 마커: 우리 글꼴, 오프라인에서도 동작) ----------
  const labelData = useRef<{ code: string; name: string; at: [number, number]; sub?: string; spot?: boolean }[]>([]);
  const dots = useRef<Spot[]>([]); // 도시 점
  function placeLabels(want: LayerSpec[], datas: GeoJSON.FeatureCollection[]) {
    const deep = datas[datas.length - 1];
    const unit = unitOf(want[want.length - 1].key), spots = new Map<string, [number, number][]>(), name = new Map<string, string>();
    for (const { properties: f } of want.length === 1 ? mainland(deep.features) : deep.features) {
      const c = unit(f!.code);
      name.set(c, f!.name);
      spots.set(c, [...(spots.get(c) ?? []), clay.current?.names?.[f!.code] ?? [f!.lx, f!.ly]]);
    }
    labelData.current = [...spots].filter(([code]) => code !== want[want.length - 1].hide).map(([code, at]) => ({
      code, name: isWhole(code) ? getRegion(code)!.name : cityOf(code) !== code ? guName(code) : name.get(code)!,
      sub: isPref(code) && shortPref(getRegion(code)!.name) !== guName(code) ? shortPref(getRegion(code)!.name) : undefined,
      at: [0, 1].map((i) => at.reduce((s, a) => s + a[i], 0) / at.length) as [number, number], // 구로 나뉜 시는 구들의 가운데
    }));
    if (want[want.length - 1].key === "JP") labelData.current = ZONES.map((z) => ({ code: z.code, name: z.city, at: z.at, sub: z.name === z.city ? undefined : z.name }));
    if (dots.current.length) labelData.current = [...dots.current.map((s) => ({ code: `spot:${s.name}`, ...s, spot: true })), ...labelData.current.filter((d) => !(isPref(d.code) && d.code === props.current.region))]; // 도시 점이 있으면 가운데 현 이름은 뺌
    refreshLabels();
  }
  function refreshLabels() {
    const m = map.current!;
    labels.current.forEach((mk) => mk.remove());
    const isWorld = active.current.length === 1;
    const vis = props.current.visits, crowd = isPref(props.current.region) ? props.current.region : null; // 시·구·정·촌이 많은 일본 현: 알려진 곳, 시, 정·촌 순
    const list = (isWorld ? labelData.current.filter((d) => d.spot || d.code === "KR" || vis.has(d.code)) : labelData.current)
      .map((d) => {
        const b = getRegion(d.code)?.bbox;
        return { ...d, minor: !!crowd && !d.spot && !vis.has(d.code) && /[정촌]$/.test(d.name) && !known(crowd, d.name), prio: d.spot ? 1e12 : (crowd && known(crowd, d.name) ? 1e10 : 0) + (crowd && /[시구]$/.test(d.name) ? 1e3 : 0) + (vis.get(d.code)?.visits ?? 0) * 1e6 + (b ? (b[2] - b[0]) * (b[3] - b[1]) : 0) };
      })
      .sort((a, b) => b.prio - a.prio);
    const sel = new Set(props.current.pick ? props.current.selected : []);
    labels.current = list.map((d) => {
      const div = document.createElement("div");
      const v = vis.get(d.code)?.visits ?? 0;
      // 세계 단계에서 다녀온 나라는 동그란 국기 배지 + 방문 횟수
      if (isWorld && v > 0) { // 색 파일을 못 받아도 배지는 나옴
        div.className = "map-badge";
        div.title = d.name;
        div.innerHTML = `<span class="mb-flag" style="background-image:url(flags/${d.code}.png)"><b>${v}</b></span>`;
      } else {
        div.className = `map-label${sel.has(d.code) ? " selected" : ""}`;
        div.textContent = /^KR-\d{2}$/.test(d.code) ? shortSido(d.name) : d.name; // 긴 이름이 작은 땅을 가리지 않게
        if (d.sub) div.append(Object.assign(document.createElement("small"), { textContent: d.sub }));
      }
      if (d.spot) div.classList.add("map-spot");
      if (d.minor && list.length > 30) div.classList.add("minor");
      return new maplibregl.Marker({ element: div, anchor: d.spot ? "top" : "center" }).setLngLat(d.at).addTo(m);
    });
    placeCat();
    declutter();
  }

  /** 둘레 이름: 화면에 보이는 부분의 가운데쯤에. 지금 보는 곳과 다른 이름을 안 가리는 자리를 찾고, 좁으면 작은 글씨로 */
  const named = useRef("");
  function nameNear() {
    const m = map.current!, G = 3, art = clay.current, view = [props.current.region, m.getCenter(), m.getZoom(), props.current.bottomInset, props.current.pick].join();
    if (view === named.current) return; // 지도가 그대로면 다시 찾지 않음
    named.current = view;
    nearNames.current.forEach((mk) => mk.remove());
    nearNames.current = [];
    if (!near.current) return;
    const { bottomInset, topInset } = props.current, W = Math.floor(m.getContainer().clientWidth / G), H = Math.floor((m.getContainer().clientHeight - bottomInset) / G), top = Math.ceil(topInset / G);
    const x = Object.assign(document.createElement("canvas"), { width: W, height: H }).getContext("2d", { willReadFrequently: true })!;
    const at = (p: GeoJSON.Position) => { const q = m.project(p as [number, number]); return [q.x / G, q.y / G] as const; };
    const fill = (f: GeoJSON.Feature, color: string) => {
      x.fillStyle = color; x.beginPath();
      const g = f.geometry as GeoJSON.Polygon | GeoJSON.MultiPolygon;
      for (const poly of g.type === "Polygon" ? [g.coordinates] : g.coordinates) for (const ring of poly) { ring.forEach((p, i) => (i ? x.lineTo(...at(p)) : x.moveTo(...at(p)))); x.closePath(); }
      x.fill("evenodd");
    };
    const codes = [...new Set(near.current.features.map((f) => nearUnit(f.properties!.code)))];
    for (const f of near.current.features) fill(f, `rgb(${codes.indexOf(nearUnit(f.properties!.code)) + 1},0,0)`);
    if (!art) for (const f of inner.current) fill(f, "rgb(255,0,0)");
    const px = x.getImageData(0, 0, W, H).data, id = new Uint8Array(W * H);
    for (let i = 0; i < id.length; i++) id[i] = px[i * 4 + 3] <= 250 ? 0 : px[i * 4] > codes.length ? 255 : px[i * 4]; // 경계에서 섞인 색은 지금 보는 곳으로
    if (art) { // 입체 그림은 둥글게 펴져 있어서 보이는 그대로 뺌
      const [l, t] = at(art.at[0]), [r, b] = at(art.at[2]);
      x.clearRect(0, 0, W, H); x.drawImage(art.canvas, l, t, r - l, b - t);
      const o = x.getImageData(0, 0, W, H).data;
      for (let i = 0; i < id.length; i++) if (o[i * 4 + 3] > 150) id[i] = 255;
    }
    const spots = new Map<number, number[]>();
    for (let j = top; j < H; j += 2) for (let i = 1; i < W; i += 2) { const c = id[j * W + i]; if (c && c < 255) (spots.get(c) ?? spots.set(c, []).get(c)!).push(j * W + i); }
    const boxes = labels.current.map((mk) => mk.getElement()).filter((e) => !e.classList.contains("is-hidden")).map((e) => e.getBoundingClientRect()).map((r) => [r.left / G, r.top / G, r.right / G, r.bottom / G]);
    const done = new Set<string>();
    // 구가 너무 작아 이름을 하나도 못 쓴 광역시는 통째로 한 번 ("대전")
    const cities = () => {
      const by = new Map<string, { ids: number[]; list: number[]; city: string }>();
      for (const [c, list] of spots) {
        const city = codes[c - 1].slice(0, 5);
        if (!/구$/.test(getRegion(codes[c - 1])!.name) || done.has(city) || props.current.region?.startsWith(city)) continue;
        const o = by.get(city) ?? by.set(city, { ids: [], list: [], city }).get(city)!;
        o.ids.push(c); o.list.push(...list);
      }
      return [...by.values()];
    };
    const jobs = [...spots].sort((a, z) => z[1].length - a[1].length).map(([c, list]) => ({ ids: [c], list, city: "" }));
    for (let q = 0, all: { ids: number[]; list: number[]; city: string }[] = jobs, more = true; ; q++) {
      if (q === all.length) { if (!more) break; more = false; all = [...all, ...cities()]; if (q === all.length) break; }
      const { ids, list, city } = all[q], c = ids[0];
      if (list.length < 14) continue;
      const r = getRegion(city || codes[c - 1])!, up = getRegion(r.parent), text = city ? shortSido(r.name).replace("전남·", "") : /구$/.test(r.name) && up && !props.current.region?.startsWith(up.code) ? `${shortSido(up.name)} ${r.name}` : isPref(r.code) ? callPref(r.code) : r.name;
      const cx = list.reduce((s, p) => s + (p % W), 0) / list.length, cy = list.reduce((s, p) => s + Math.floor(p / W), 0) / list.length;
      let best: { s: number; i: number; j: number; w: number; h: number; big: boolean } | null = null;
      for (const big of [true, false]) {
        const w = (text.length * (big ? 12.5 : 10.5)) / G / 2, h = (big ? 16 : 13) / G / 2;
        for (const p of list) {
          const i = p % W, j = Math.floor(p / W);
          if (i - w < 1 || i + w > W - 1 || j - h < top || j + h > H - 1 || boxes.some((q) => i - w < q[2] + 1 && i + w > q[0] - 1 && j - h < q[3] && j + h > q[1])) continue;
          let mine = 0, n = 0, bad = false;
          for (let y = Math.ceil(j - h); y <= j + h && !bad; y++) for (let z = Math.ceil(i - w); z <= i + w; z++) { const v = id[y * W + z]; if (v === 255) { bad = true; break; } n++; if (ids.includes(v)) mine++; }
          if (bad || mine / n < (big ? .85 : .55)) continue;
          const score = mine / n * 30 - Math.hypot(i - cx, j - cy);
          if (!best || score > best.s) best = { s: score, i, j, w, h, big };
        }
        if (best) break;
      }
      if (!best) continue;
      if (/구$/.test(r.name)) done.add(r.code.slice(0, 5));
      const div = document.createElement("div");
      div.className = `map-label map-near${best.big ? "" : " small"}`;
      div.textContent = text;
      boxes.push([best.i - best.w, best.j - best.h, best.i + best.w, best.j + best.h]);
      nearNames.current.push(new maplibregl.Marker({ element: div, anchor: "center" }).setLngLat(m.unproject([best.i * G, best.j * G])).addTo(m));
    }
  }

  // 냥이: 지금 단계에서 가장 최근에 간 지역 위에
  const catMarker = useRef<maplibregl.Marker | null>(null), catWas = useRef<string | null>(null);
  function placeCat() {
    catMarker.current?.remove();
    catMarker.current = null;
    const path = props.current.cat ? mapPath(props.current.cat) : [];
    const at = labelData.current.find((d) => path.includes(d.code));
    if (!at || active.current.length === 1) return;
    const d = document.createElement("div"), pic = d.appendChild(document.createElement("i")); // 바깥 상자는 지도가 옮기므로 움직임은 안쪽 그림에
    d.className = catWas.current === props.current.cat ? "map-cat" : "map-cat hop";
    const small = props.current.region === "JP"; // 이름이 촘촘한 일본 전체 지도: 작게, 옆 이름에 안 닿게 왼쪽으로
    d.classList.toggle("small", small || aside.current.small);
    pic.style.translate = `${aside.current.x}px ${aside.current.y}px`; // 이름을 다시 놓을 때 서 있던 자리에서 이어 감
    catWas.current = props.current.cat ?? null;
    pic.style.backgroundImage = `url(${catSrc(catNow(usePrefs.getState().cat))})`;
    d.setAttribute("aria-hidden", "true");
    catMarker.current = new maplibregl.Marker({ element: d, anchor: "bottom", offset: [small ? -9 : 0, -7] }).setLngLat(at.at).addTo(map.current!);
  }

  /** 국기 배지끼리 겹치면 서로 조금씩 밀어냄. 지도가 움직이는 동안 매 순간 계산 → 확대하면 제 나라로 부드럽게 돌아감 */
  const isBadge = (mk: maplibregl.Marker) => mk.getElement().classList.contains("map-badge");
  function spreadBadges() {
    const m = map.current!, right = m.getContainer().clientWidth - 24, GAP = 33;
    const list = labels.current.filter(isBadge);
    const at = list.map((mk) => m.project(mk.getLngLat())), to = at.map((a) => ({ x: a.x, y: a.y }));
    for (let n = 0; n < 40; n++) {
      let moved = false;
      for (let i = 0; i < to.length; i++) for (let j = i + 1; j < to.length; j++) {
        const x = to[j].x - to[i].x, y = to[j].y - to[i].y, d = Math.hypot(x, y) || 0.01;
        if (d > GAP - 0.1) continue;
        const k = (GAP - d) / d / 2;
        to[i].x -= x * k; to[i].y -= y * k; to[j].x += x * k; to[j].y += y * k;
        moved = true;
      }
      to.forEach((t, i) => { t.x = Math.max(Math.min(at[i].x, 17), Math.min(Math.max(at[i].x, right), t.x)); }); // 밀려서 화면 밖으로 나가지 않게
      if (!moved) break;
    }
    list.forEach((mk, i) => { (mk.getElement().firstElementChild as HTMLElement).style.transform = `translate(${to[i].x - at[i].x}px, ${to[i].y - at[i].y}px)`; });
  }

  /** 겹치는 라벨 숨기기 (우선순위: 방문 많은 곳 → 큰 지역) */
  function declutter() {
    const house = homeMarker.current?.getElement().getBoundingClientRect();
    spreadBadges();
    const badges = labels.current.filter(isBadge).map((mk) => mk.getElement().firstElementChild!.getBoundingClientRect());
    const placed: DOMRect[] = house ? [house, ...badges] : badges;
    const hits = (r: { left: number; right: number; top: number; bottom: number }) =>
      placed.some((q) => r.left < q.right + 2 && r.right > q.left - 2 && r.top < q.bottom && r.bottom > q.top);
    const onHouse = (r: DOMRect, off: { x: number; y: number }) => !!house &&
      r.left - off.x < house.right + 2 && r.right - off.x > house.left - 2 && r.top - off.y < house.bottom && r.bottom - off.y > house.top;
    /** 집 표시의 위·아래·오른쪽·왼쪽에 바로 붙는 자리 */
    const besideHouse = (r: DOMRect, off: { x: number; y: number }): [number, number][] => {
      const up = house!.top - 1 - (r.bottom - off.y), down = house!.bottom + 1 - (r.top - off.y);
      const right = house!.right + 3 - (r.left - off.x), left = house!.left - 3 - (r.right - off.x);
      const at: [number, number][] = [[0, up], [0, down], [right, 0], [left, 0], [right, up / 2], [left, up / 2], [right, down / 2], [left, down / 2]];
      return at.sort((a, b) => Math.hypot(...a) - Math.hypot(...b)); // 가장 조금 움직이는 자리부터
    };
    /** 화면 가장자리에 걸린 이름은 안쪽으로 밀고, 땅 가운데가 화면 밖이면 숨김 → 글자가 반만 보이지 않게 */
    const wide = map.current!.getContainer().getBoundingClientRect();
    const inside = (r: DOMRect, off: { x: number; y: number }): [number, number][] => {
      const l = r.left - off.x - wide.left - 4, rr = wide.right - 4 - (r.right - off.x), dx = l < 0 ? -l : rr < 0 ? rr : 0;
      return Math.abs(dx) > r.width / 2 + 4 ? [] : [[dx, 0]];
    };
    // 집 표시와 겹치는 이름은 맨 뒤로 → 다른 이름의 자리를 빼앗지 않고 남은 자리로 비켜 감
    const last = (mk: maplibregl.Marker) => Number(onHouse(mk.getElement().getBoundingClientRect(), mk.getOffset()));
    const names = labels.current.filter((mk) => !isBadge(mk));
    // 두 줄 이름은 첫 줄만으로 자리를 잡은 뒤, 남는 자리가 있으면 둘째 줄도
    const small = names.filter((mk) => mk.getElement().querySelector("small"));
    small.forEach((mk) => mk.getElement().classList.add("one"));
    const own = new Map<maplibregl.Marker, DOMRect>();
    for (const mk of house ? names.sort((a, b) => last(a) - last(b)) : names) {
      const el = mk.getElement();
      const off = mk.getOffset();
      const r0 = el.getBoundingClientRect();
      if (r0.width === 0 || (el.classList.contains("minor") && map.current!.getZoom() < fit.current + .9)) { el.classList.add("is-hidden"); continue; } // 작은 마을은 늘리면
      const tries = onHouse(r0, off) ? besideHouse(r0, off) // 집 표시와 겹치는 이름만 비켜 줌
        : inside(r0, off);
      let ok: [number, number] | null = null;
      for (const [dx, dy] of tries) {
        const r = { left: r0.left - off.x + dx, right: r0.right - off.x + dx, top: r0.top - off.y + dy, bottom: r0.bottom - off.y + dy };
        if (!hits(r)) { ok = [dx, dy]; own.set(mk, new DOMRect(r.left, r.top, r.right - r.left, r.bottom - r.top)); placed.push(own.get(mk)!); break; }
      }
      el.classList.toggle("is-hidden", !ok);
      if (ok && (ok[0] !== off.x || ok[1] !== off.y)) mk.setOffset(ok);
    }
    for (const mk of small) {
      const i = placed.indexOf(own.get(mk)!), el = mk.getElement();
      if (i < 0) continue;
      const [one] = placed.splice(i, 1);
      el.classList.remove("one");
      const r = el.getBoundingClientRect(), fits = !hits(r);
      if (!fits) el.classList.add("one");
      placed.push(fits ? r : one);
    }
    stepAside();
  }
  /** 냥이가 이름을 가리면 가까운 빈자리로 비켜 섬. 좁은 곳에서는 작아져서 제 이름 바로 옆에. 지도가 움직이는 동안에도 계속 */
  const aside = useRef({ x: 0, y: 0, small: false, at: 0 });
  function stepAside() {
    const cat = catMarker.current;
    if (!cat) return;
    const el = cat.getElement(), pic = el.firstElementChild as HTMLElement, c = el.getBoundingClientRect(), tiny = props.current.region === "JP", was = aside.current;
    const x0 = (c.left + c.right) / 2, y0 = c.bottom; // 제 이름에 바로 선 자리
    const words = labels.current.filter((mk) => !mk.getElement().classList.contains("is-hidden")).map((mk) => mk.getElement().getBoundingClientRect());
    if (homeMarker.current) words.push(homeMarker.current.getElement().getBoundingClientRect());
    let best = { x: 0, y: 0, small: tiny, cost: Infinity };
    for (const size of tiny ? [44] : [62, 44]) for (const [x, y] of [[0, 0], [-12, 0], [12, 0], [-24, 0], [24, 0], [size / 2 + 18, size / 2 + 7], [-size / 2 - 18, size / 2 + 7], [0, size + 16]]) {
      const l = x0 + x - size / 2 + 6, r = l + size - 12, b = y0 + y - 4, t = b - size + 8, small = size < 62;
      const over = words.reduce((sum, q) => sum + Math.max(0, Math.min(r, q.right) - Math.max(l, q.left)) * Math.max(0, Math.min(b, q.bottom) - Math.max(t, q.top)), 0);
      const cost = over * .3 + Math.hypot(x, y) + (small ? 12 : 0) - (over < 20 && was.x === x && was.y === y && was.small === small ? 14 : 0); // 이름을 안 가리면 서 있던 자리를 지킴 → 왔다 갔다 하지 않게
      if (cost < best.cost) best = { x, y, small, cost };
    }
    el.classList.toggle("small", best.small);
    pic.style.translate = `${best.x}px ${best.y}px`;
    aside.current = { ...best, at: performance.now() };
  }
  useEffect(() => {
    const m = map.current!;
    const f = () => declutter();
    let pause = 0;
    const moving = () => {
      spreadBadges();
      if (performance.now() - aside.current.at > 80) stepAside();
      clearTimeout(pause); pause = window.setTimeout(f, 90); // 손가락이 잠깐 멈추면 떼기 전이라도 이름까지 다시 놓음
    };
    m.on("move", moving);
    m.on("moveend", f);
    m.on("idle", nameNear);
    return () => { clearTimeout(pause); m.off("move", moving); m.off("moveend", f); m.off("idle", nameNear); };
  }, []);

  // 독도: 늘 제자리에. 처음 화면은 한반도 중심이라 지도를 동쪽으로 밀면 보임. 그림에 섬이 없는 단계에서는 작은 섬도 함께 그림. 일본 지도에서는 둘레의 한국 땅과 같은 색
  const went = p.visits.has("KR-4794025000") || p.visits.has("KR-47940"), korea = p.visits.has("KR");
  useEffect(() => {
    const r = p.region;
    if (!r) return;
    const far = r.startsWith("KR") ? "" : korea ? "--map-far-v" : "--map-far", isle = r !== "KR" && r !== "KR-47", d = document.createElement("div");
    d.className = `map-label map-dokdo${far && " map-near"}`;
    d.innerHTML = `${isle ? `<svg width="30" height="16" viewBox="0 0 30 16" aria-hidden="true"><path d="M2 11 7 2l6 3 3 7-6 3-6-1zM17 12l3-7 5 2 3 5-4 3-5-1z" fill="var(${far || (went ? "--v2" : "--map-land")})" stroke="var(--map-edge)" stroke-linejoin="round"/></svg>` : ""}<span>독도</span>`;
    const into = { KR: "KR-47", "KR-47": "KR-47940", "KR-47940": "KR-4794025000" }[r];
    if (into) { d.classList.add("tap"); d.onclick = (e) => { e.stopPropagation(); props.current.onTap(into, { drillable: !!childLayerUrl(into), inFocus: true }); }; }
    const mk = new maplibregl.Marker({ element: d, anchor: isle ? "center" : "top", offset: isle ? [0, 0] : [0, 7] }).setLngLat(DOKDO).addTo(map.current!);
    return () => { mk.remove(); };
  }, [p.region, went, korea]);

  // 내 집. 세계 지도에서는 국기와 겹쳐서 나라 안으로 들어왔을 때만. 눌러도 아래 지역이 눌리게 함
  const [hLat, hLng] = p.region && p.home ? [p.home.lat, p.home.lng] : [null, null];
  useEffect(() => {
    if (hLat == null || hLng == null) return;
    const d = document.createElement("div");
    d.className = "map-home";
    d.setAttribute("role", "img");
    d.setAttribute("aria-label", "우리 집");
    d.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3 2.5 11.2a1 1 0 0 0 .7 1.8H5v6.5A1.5 1.5 0 0 0 6.5 21H10v-5h4v5h3.5a1.5 1.5 0 0 0 1.5-1.5V13h1.8a1 1 0 0 0 .7-1.8Z"/></svg>`;
    const mk = new maplibregl.Marker({ element: d, anchor: "center" }).setLngLat([hLng, hLat]).addTo(map.current!);
    homeMarker.current = mk;
    declutter();
    return () => { mk.remove(); homeMarker.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hLat, hLng]);

  // 가게 핀 (동 단계, 해외는 나라 단계)
  const pinMarkers = useRef<maplibregl.Marker[]>([]);
  useEffect(() => {
    ready.current?.then(() => {
      pinMarkers.current.forEach((m) => m.remove());
      pinMarkers.current = (p.pins ?? []).map((pin) => {
        const b = document.createElement("button");
        b.className = "map-pin";
        b.setAttribute("aria-label", pin.name);
        b.innerHTML = `<svg width="30" height="38" viewBox="-12 -34 24 36" aria-hidden="true"><path d="M0 0 C-7 -10 -11 -14 -11 -22 A11 11 0 1 1 11 -22 C11 -14 7 -10 0 0Z" fill="var(--flag)" stroke="#fff" stroke-width="2"/><circle cy="-22" r="4" fill="#fff"/></svg><span>${pin.name.replace(/[<>&]/g, "")}</span>`;
        b.addEventListener("click", (e) => { e.stopPropagation(); props.current.onPin?.(pin.tripId); });
        return new maplibregl.Marker({ element: b, anchor: "bottom" }).setLngLat([pin.lng, pin.lat]).addTo(map.current!);
      });
    });
  }, [p.pins]);

  return <div ref={el} className="map-root" aria-label="여행 지도" />;
}
