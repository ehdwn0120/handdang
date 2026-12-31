# 일본 지방 경계선(현 경계는 뺌)과 한글로 찾을 여행 도시를 만듦: python3 scripts/build-japan.py  (pip install shapely)
import json, re
from shapely.geometry import shape, mapping, Point
from shapely.ops import unary_union
g = json.load(open("public/geo/world/a1/JP.json"))
prefs = {f["properties"]["code"]: shape(f["geometry"]).buffer(0) for f in g["features"]}
src = open("src/geo/lands.ts").read().split("  VN: land(")[0]  # 일본 부분만
out = []
for name, codes in re.findall(r'\["([^"]+)", "[^"]+", \[[^\]]+\], "([\d ]+)"\]', src):
    u = unary_union([prefs[f"JP-{c}"].buffer(0.004) for c in codes.split()]).buffer(-0.004)
    polys = [u] if u.geom_type == "Polygon" else list(u.geoms)
    lines = [[[round(x, 4), round(y, 4)] for x, y in p.exterior.coords] for p in polys if p.area > 0.002]
    out.append({"type": "Feature", "properties": {"code": f"JP:{name}"}, "geometry": {"type": "MultiLineString", "coordinates": lines}})
json.dump({"type": "FeatureCollection", "features": out}, open("public/geo/world/a1/JP-edge.json", "w"), ensure_ascii=False, separators=(",", ":"))

# 기본 도시 목록에 없는 여행지 (한글, 영어, 경도, 위도, 있어야 할 현)
T = """벳푸 Beppu 131.4914 33.2846 44|유후인 Yufuin 131.358 33.2633 44|하코네 Hakone 139.1069 35.2324 14|닛코 Nikko 139.6982 36.7199 09|가마쿠라 Kamakura 139.5467 35.3192 14|다카야마 Takayama 137.2522 36.1461 21|시라카와고 Shirakawago 136.9061 36.2578 21|시라하마 Shirahama 135.3482 33.6782 30|후라노 Furano 142.3831 43.342 01|비에이 Biei 142.467 43.5883 01|노보리베츠 Noboribetsu 141.1067 42.4129 01|가와구치코 Kawaguchiko 138.7669 35.4983 19|아타미 Atami 139.0716 35.096 22|구사쓰온천 Kusatsu 138.5961 36.6207 10|긴잔온천 Ginzan 140.5306 38.5703 06|가와고에 Kawagoe 139.4858 35.9251 11|이시가키 Ishigaki 124.1557 24.3448 47|미야코지마 Miyakojima 125.2811 24.8055 47|이토시마 Itoshima 130.1955 33.5572 40|다자이후 Dazaifu 130.5239 33.5128 40|기노사키 Kinosaki 134.8133 35.6256 28|아마노하시다테 Amanohashidate 135.1919 35.5697 26|우지 Uji 135.7997 34.8845 26|히메지 Himeji 134.6853 34.8151 28|구라시키 Kurashiki 133.772 34.585 33|나가사키 Nagasaki 129.8737 32.7503 42|하코다테 Hakodate 140.7288 41.7687 01|마쓰모토 Matsumoto 137.972 36.238 20"""
f = "public/geo/world/cities.json"
c = json.load(open(f))
have = {re.sub("시$", "", x[0]) for x in c if x[2] == "JP"}
for t in T.split("|"):
    ko, en, x, y, p = t.split(" ")
    x, y = float(x), float(y)
    near = min(prefs, key=lambda k: prefs[k].distance(Point(x, y)))
    if near != f"JP-{p}": print("현이 다름", ko, near, p)
    if ko not in have: c.append([ko, en, "JP", x, y]); print("더함", ko)
json.dump(c, open(f, "w"), ensure_ascii=False, separators=(",", ":"))
