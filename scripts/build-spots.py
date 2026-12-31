# 해외 명소 위치 찾기: python3 scripts/build-spots.py jp|vn   (OpenStreetMap Nominatim, 1초에 한 번. 이미 찾은 것은 다시 묻지 않음)
import json, os, subprocess, sys, time, urllib.parse as u
import shapely; from shapely.geometry import shape
CC = sys.argv[1]; OUT = os.environ.get("OUT") or f"public/geo/{CC}/1/spots.json"
os.makedirs(os.path.dirname(OUT), exist_ok=True)
P = {f["properties"]["code"][3:]: shape(f["geometry"]).buffer(0.05) for f in json.load(open(f"public/geo/world/a1/{CC.upper()}.json"))["features"]}
have = {(r[0], r[2]): r for r in json.load(open(OUT))} if os.path.exists(OUT) else {}
KO = {"theme_park": "놀이공원", "museum": "박물관", "zoo": "동물원", "aquarium": "수족관", "station": "역", "aerodrome": "공항", "place_of_worship": "절·신사", "castle": "성", "park": "공원", "hot_spring": "온천", "marketplace": "시장"}
out = []
for l in open(f"scripts/{CC}-spots.txt").read().strip().split("\n"):
    p, ko, also, ja, *own = l.split("|") # own: 지도에서 못 찾아 직접 적은 "경도,위도"
    r = have.get((ko, ja))
    if not r:
        time.sleep(1.1)
        q = subprocess.run(["curl", "-s", "-m", "20", "-A", "travel-map-data-build", "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&countrycodes=" + CC + "&q=" + u.quote(ja)], capture_output=True, text=True).stdout
        if own: q = json.dumps([{**dict(zip(("lon", "lat"), own[0].split(","))), "type": ""}])
        try: h = [x for x in json.loads(q) if own or P[p].contains(shapely.Point(float(x["lon"]), float(x["lat"])))]
        except ValueError: h = []
        if not h: print("못 찾음", p, ko, ja, flush=True); continue
        kind = next((v for k, v in {"공항": "공항", "온천": "온천", "시장": "시장", "박물관": "박물관", "미술관": "미술관", "수족관": "수족관", "동물원": "동물원", "공원": "공원", "신사": "신사", "역": "역"}.items() if ko.endswith(k) or k in ko.split(" ")), KO.get(h[0]["type"], "명소"))
        r = [ko, also, ja, p, round(float(h[0]["lon"]), 4), round(float(h[0]["lat"]), 4), kind]
    r[1] = also; out.append(r)
    json.dump(out + [v for k, v in have.items() if v not in out], open(OUT, "w"), ensure_ascii=False, separators=(",", ":"))
json.dump(out, open(OUT, "w"), ensure_ascii=False, separators=(",", ":")); print("모두", len(out))
