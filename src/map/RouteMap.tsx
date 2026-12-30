// 도는 순서를 보여 주는 약도: 색을 뺀 실제 지도 위에 번호와 곧은 점선. 인터넷이 없으면 번호와 선만
import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource, Map as MlMap, StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { idOf, type Stop } from "../lib/route";
import "./map.css";
maplibregl.setWorkerUrl(workerUrl);

const css = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const ko = ["coalesce", ["get", "name:ko"], ["get", "name"]];
const geo = (stops: Stop[]): GeoJSON.FeatureCollection => ({
  type: "FeatureCollection",
  features: [
    { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: stops.map((s) => [s.lng, s.lat]) } },
    ...stops.map((s): GeoJSON.Feature => ({ type: "Feature", properties: { name: s.name }, geometry: { type: "Point", coordinates: [s.lng, s.lat] } })),
  ],
});

function styleOf(stops: Stop[]): StyleSpecification {
  const [land, water, road, soft, ink] = ["--rm-land", "--rm-water", "--rm-road", "--ink-2", "--ink"].map(css);
  const big = ["match", ["get", "class"], ["motorway", "trunk", "primary"], true, false];
  const text = (size: number) => ({ "text-field": ko, "text-font": ["Noto Sans Regular"], "text-size": size, "text-max-width": 7 });
  const halo = (color: string) => ({ "text-color": color, "text-halo-color": land, "text-halo-width": 1.5 });
  return {
    version: 8,
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: {
      ofm: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
      way: { type: "geojson", data: geo(stops) },
    },
    layers: [
      { id: "land", type: "background", paint: { "background-color": land } },
      { id: "water", type: "fill", source: "ofm", "source-layer": "water", paint: { "fill-color": water } },
      { id: "river", type: "line", source: "ofm", "source-layer": "waterway", paint: { "line-color": water, "line-width": 1.5 } },
      { id: "minor", type: "line", source: "ofm", "source-layer": "transportation", minzoom: 13, filter: ["in", ["get", "class"], ["literal", ["tertiary", "minor"]]], paint: { "line-color": road, "line-width": ["interpolate", ["linear"], ["zoom"], 13, .6, 16, 5] } },
      { id: "major", type: "line", source: "ofm", "source-layer": "transportation", filter: ["any", big, ["==", ["get", "class"], "secondary"]], paint: { "line-color": road, "line-width": ["interpolate", ["linear"], ["zoom"], 8, .8, 12, 2, 16, 9] } },
      { id: "rail", type: "line", source: "ofm", "source-layer": "transportation", minzoom: 10, filter: ["==", ["get", "class"], "rail"], paint: { "line-color": soft, "line-opacity": .45, "line-width": 1, "line-dasharray": [4, 2] } },
      { id: "way", type: "line", source: "way", filter: ["==", ["geometry-type"], "LineString"], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": css("--fact"), "line-width": 3.5, "line-dasharray": [.1, 2] } },
      { id: "town", type: "symbol", source: "ofm", "source-layer": "place", filter: ["in", ["get", "class"], ["literal", ["city", "town", "suburb"]]], layout: text(13), paint: halo(soft) },
      { id: "station", type: "symbol", source: "ofm", "source-layer": "poi", minzoom: 12, filter: ["all", ["==", ["get", "class"], "railway"], ["==", ["get", "subclass"], "station"]], layout: text(11), paint: halo(soft) },
      { id: "name", type: "symbol", source: "way", filter: ["==", ["geometry-type"], "Point"], layout: { ...text(13), "text-anchor": "top", "text-offset": [0, 1.1], "text-padding": 4 }, paint: { ...halo(ink), "text-halo-width": 2 } },
    ] as StyleSpecification["layers"],
  };
}

export default function RouteMap({ stops }: { stops: Stop[] }) {
  const el = useRef<HTMLDivElement>(null), map = useRef<MlMap | null>(null);
  const key = stops.map(idOf).join("|"), places = stops.map(idOf).sort().join("|");
  useEffect(() => {
    let m: MlMap;
    try {
      m = new maplibregl.Map({
        container: el.current!, style: styleOf(stops), maxZoom: 17, dragRotate: false, pitchWithRotate: false, touchPitch: false, fadeDuration: 0,
        attributionControl: false, localIdeographFontFamily: "Pretendard, sans-serif",
        cooperativeGestures: true, // 한 손가락은 화면 넘기기, 두 손가락은 지도
        locale: { "CooperativeGesturesHandler.MobileHelpText": "두 손가락으로 움직여요", "CooperativeGesturesHandler.WindowsHelpText": "Ctrl을 누르고 굴리면 커져요", "CooperativeGesturesHandler.MacHelpText": "⌘를 누르고 굴리면 커져요" },
      });
    } catch (e) { console.warn("route map", e); return; } // 지도를 못 그리는 폰은 목록만
    m.touchZoomRotate.disableRotation();
    m.on("error", () => {}); // 바탕 지도를 못 받아도 번호와 선은 보임
    map.current = m;
    return () => { map.current = null; m.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // 순서가 바뀌면 번호와 선만, 곳이 바뀌면 보이는 범위도
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const put = () => m.getSource<GeoJSONSource>("way")?.setData(geo(stops));
    if (m.getSource("way")) put(); else m.once("style.load", put);
    const pins = stops.map((s, i) => new maplibregl.Marker({ element: Object.assign(document.createElement("i"), { className: "route-pin", textContent: String(i + 1) }) }).setLngLat([s.lng, s.lat]).addTo(m));
    return () => { m.off("style.load", put); pins.forEach((p) => p.remove()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => {
    if (!stops.length) return;
    map.current?.fitBounds(stops.reduce((b, s) => b.extend([s.lng, s.lat]), new maplibregl.LngLatBounds()), { padding: { top: 34, bottom: 66, left: 44, right: 44 }, maxZoom: 14.5, animate: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [places]);
  return (
    <div className="route-map">
      <div ref={el} role="img" aria-label={`약도: ${stops.map((s, i) => `${i + 1} ${s.name}`).join(", ")}`} />
      <small>© OpenFreeMap · OpenMapTiles · OpenStreetMap</small>
    </div>
  );
}
