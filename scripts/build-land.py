# 해외 나라의 성 지도와 지방 경계선: python3 scripts/build-land.py VN <ne_10m_admin_1_states_provinces.geojson>
#  결과 public/geo/world/a1/VN.json, VN-edge.json, index.json의 그 나라 줄, cities.json에 없는 여행지. (일본 지방 경계선은 build-japan.py)
import json, re, sys, warnings
import numpy as np
import shapely; from shapely.geometry import LineString, Point, mapping, shape
from shapely.ops import linemerge, polygonize, polylabel, unary_union
warnings.filterwarnings("ignore")
CC, SRC = sys.argv[1:3]; A1 = "public/geo/world/a1/"
# 자료의 한글 이름이 틀리거나 어색한 곳
NAME = {"VN-53": "박깐성", "VN-66": "흥옌성", "VN-39": "동나이성", "VN-SG": "호치민", "VN-26": "트어티엔후에성"}
# 한국 사람이 찾는 이름 (한글, 로마자, 경도, 위도)
CITY = {"VN": "나트랑 Nha_Trang 109.1943 12.2432|사파 Sapa 103.8430 22.3350|호이안 Hoi_An 108.3287 15.8801|무이네 Mui_Ne 108.2870 10.9333|푸꾸옥 Phu_Quoc 103.9640 10.2170|하롱 Ha_Long 107.0430 20.9530|깟바 Cat_Ba 107.0480 20.7270|퐁냐 Phong_Nha 106.2840 17.6090|목쩌우 Moc_Chau 104.6300 20.8500|마이쩌우 Mai_Chau 105.0830 20.6650"}
fs = [(f["properties"]["iso_3166_2"], shape(f["geometry"]).buffer(0)) for f in json.load(open(SRC))["features"] if f["properties"]["iso_a2"] == CC]
if CC == "VN": # 자료에는 껀터 시내가 옆의 하우장성에 들어 있음
    d = dict(fs); up = d["VN-73"].intersection(shapely.box(105, 9.965, 106.5, 11)); d["VN-CT"], d["VN-73"] = unary_union([d["VN-CT"], up]), d["VN-73"].difference(up); fs = list(d.items())
index = json.load(open("public/geo/index.json")); R = index["regions"]
def curve(l): # 모서리를 둥글게
    p = np.array(l.coords); closed = (p[0] == p[-1]).all()
    for _ in range(2):
        q = np.empty((2 * len(p) - 2, 2)); q[0::2] = .75 * p[:-1] + .25 * p[1:]; q[1::2] = .25 * p[:-1] + .75 * p[1:]
        p = np.vstack([q, q[:1]]) if closed else np.vstack([p[:1], q[1:-1], p[-1:]])
    return LineString(p)
# 이웃끼리 같은 선을 나눠 갖게 한 채로 폄 (build-smooth.py와 같은 방법)
gs = list(shapely.coverage_simplify([g for _, g in fs], .006)); net = linemerge(unary_union([g.boundary for g in gs])); own = [[] for _ in gs]; tree = shapely.STRtree(gs)
for c in polygonize(unary_union([curve(l) for l in net.geoms])):
    i = max(tree.query(c), key=lambda i: c.intersection(gs[i]).area, default=None)
    if i is not None and c.intersection(gs[i]).area > c.area * .4: own[i].append(c)
gs = [g.buffer(0) for g in shapely.set_precision(shapely.coverage_simplify([unary_union(o) for o in own], .002), 1e-4)]
prefs, out = {}, []
polys = lambda g: [p for p in getattr(g, "geoms", [g]) if p.geom_type == "Polygon"]
rnd = lambda v: [rnd(x) for x in v] if isinstance(v, (list, tuple)) else round(v, 4)
for (code, _), g in sorted(zip(fs, gs), key=lambda x: x[0][0]):
    ps = polys(g); big = max(ps, key=lambda p: p.area); g = shapely.MultiPolygon([p for p in ps if p.area > .0008 or p is big]); at = polylabel(big, .01)
    if code == "VN-47": at = Point(105.05, 9.95) # 섬이 아니라 본토
    name = NAME.get(code, R[code]["n"]); prefs[code] = g
    R[code].update(n=name, b=rnd(g.bounds), c=rnd([at.x, at.y]))
    out.append({"type": "Feature", "properties": {"code": code, "name": name, "parent": CC, "lx": rnd(at.x), "ly": rnd(at.y)}, "geometry": {"type": "MultiPolygon", "coordinates": rnd(mapping(g)["coordinates"])}})
dump = lambda j, f: (open(f, "w").write(json.dumps(j, ensure_ascii=False, separators=(",", ":"))), print(f))
dump({"type": "FeatureCollection", "features": out}, f"{A1}{CC}.json"); dump(index, "public/geo/index.json")
block = re.search(rf'land\("{CC}".*?zones: \[(.*?)\n    \],', open("src/geo/lands.ts").read(), re.S)[1]; edge = []; left = set(prefs)
for name, codes in re.findall(r'\["([^"]+)", "[^"]+", \[[^\]]+\], "([^"]+)"\]', block):
    codes = [f"{CC}-{c}" for c in codes.split()]; left -= set(codes)
    u = unary_union([prefs[c].buffer(.004) for c in codes]).buffer(-.004).simplify(.003)
    edge.append({"type": "Feature", "properties": {"code": f"{CC}:{name}"}, "geometry": {"type": "MultiLineString", "coordinates": [[rnd(c) for c in p.exterior.coords] for p in polys(u) if p.area > .002]}})
assert not left, left
dump({"type": "FeatureCollection", "features": edge}, f"{A1}{CC}-edge.json")
cf = "public/geo/world/cities.json"; cities = json.load(open(cf)); have = {c[0] for c in cities if c[2] == CC}
for t in CITY[CC].split("|"):
    ko, en, x, y = t.split(" ")
    if ko not in have: cities.append([ko, en.replace("_", " "), CC, float(x), float(y)])
dump(cities, cf)
