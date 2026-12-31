# 해외 나라의 성 지도와 지방 경계선: python3 scripts/build-land.py VN <ne_10m_admin_1_states_provinces.geojson>   (대만은 npm taiwan-atlas의 counties-10t.json: 대만 내무부 경계, MIT)
#  결과 public/geo/world/a1/VN.json, VN-edge.json, index.json의 그 나라 줄, cities.json에 없는 여행지. (일본 지방 경계선은 build-japan.py)
import json, re, sys, warnings
import numpy as np
import shapely; from shapely.geometry import LineString, Point, mapping, shape
from shapely.ops import linemerge, polygonize, polylabel, unary_union
warnings.filterwarnings("ignore")
CC, SRC = sys.argv[1:3]; A1 = "public/geo/world/a1/"
# 자료의 한글 이름이 틀리거나 어색한 곳
NAME = {"VN-53": "박깐성", "VN-66": "흥옌성", "VN-39": "동나이성", "VN-SG": "호치민", "VN-26": "트어티엔후에성", "TW-TXG": "타이중시", "TH-83": "푸켓"}
# 한국 사람이 찾는 이름 (한글, 로마자, 경도, 위도)
CITY = {"VN": "나트랑 Nha_Trang 109.1943 12.2432|사파 Sapa 103.8430 22.3350|호이안 Hoi_An 108.3287 15.8801|무이네 Mui_Ne 108.2870 10.9333|푸꾸옥 Phu_Quoc 103.9640 10.2170|하롱 Ha_Long 107.0430 20.9530|깟바 Cat_Ba 107.0480 20.7270|퐁냐 Phong_Nha 106.2840 17.6090|목쩌우 Moc_Chau 104.6300 20.8500|마이쩌우 Mai_Chau 105.0830 20.6650",
  "TW": "지우펀 Jiufen 121.8449 25.1092|단수이 Tamsui 121.4406 25.1692|예류 Yehliu 121.6905 25.2063|스펀 Shifen 121.7755 25.0411|자오시 Jiaoxi 121.7697 24.8270|르웨탄 Sun_Moon_Lake 120.9150 23.8650|일월담 Sun_Moon_Lake 120.9150 23.8650|아리산 Alishan 120.8030 23.5110|컨딩 Kenting 120.7977 21.9460|타이루거 Taroko 121.6220 24.1586|네이완 Neiwan 121.1823 24.7053|베이터우 Beitou 121.5086 25.1366|시먼딩 Ximending 121.5070 25.0421|우라이 Wulai 121.5510 24.8630|펑후 Penghu 119.5666 23.5655|진먼 Kinmen 118.3180 24.4330",
  "TH": "파타야 Pattaya 100.8830 12.9276|푸켓 Phuket 98.3923 7.8804|꼬사무이 Ko_Samui 100.0137 9.5120|코사무이 Ko_Samui 100.0137 9.5120|꼬팡안 Ko_Pha_Ngan 100.0190 9.7430|꼬따오 Ko_Tao 99.8390 10.0920|꼬창 Ko_Chang 102.3370 12.0550|꼬사멧 Ko_Samet 101.4500 12.5650|꼬란 Ko_Lan 100.7790 12.9180|피피섬 Phi_Phi_Islands 98.7740 7.7400|크라비 Krabi 98.9120 8.0520|아오낭 Ao_Nang 98.8230 8.0320|카오락 Khao_Lak 98.2560 8.6400|빠이 Pai 98.4400 19.3590|카오야이 Khao_Yai 101.4160 14.5500|꼬리뻬 Ko_Lipe 99.3050 6.4890|암파와 Amphawa 99.9560 13.4260|담넌사두억 Damnoen_Saduak 99.9590 13.5190|치앙칸 Chiang_Khan 101.6600 17.8980|카오코 Khao_Kho 101.0000 16.6300|차암 Cha-am 99.9670 12.7980"}
FINE = .3 if CC == "TW" else 1 # 작은 나라는 덜 줄임
SRC = json.load(open(SRC))
if CC == "TW": # 국가발전위원회 번호 → 기록에 쓰는 코드. 마쭈(롄장현)는 기록 코드가 없고, 먼바다의 작은 섬들은 색칠할 땅에서 뺌
    ID = dict(zip("63000 65000 68000 66000 67000 64000 10002 10004 10005 10007 10008 10009 10010 10013 10014 10015 10016 10017 10018 10020 09020".split(), "TPE TPQ TAO TXG TNN KHH ILA HSQ MIA CHA NAN YUN CYQ PIF TTT HUA PEN KEE HSZ CYI KIN".split()))
    (sx, sy), (tx, ty) = SRC["transform"]["scale"], SRC["transform"]["translate"]; arcs = [np.cumsum(a, 0) * [sx, sy] + [tx, ty] for a in SRC["arcs"]]
    ring = lambda r: np.vstack([arcs[i] if i >= 0 else arcs[~i][::-1] for i in r]); near = unary_union([shapely.box(119.2, 21.8, 122.2, 25.5), shapely.box(118.1, 24.3, 118.6, 24.6)])
    fs = [(f"TW-{ID[g['properties']['COUNTYCODE']]}", unary_union([shapely.Polygon(ring(p[0]), [ring(h) for h in p[1:]]).buffer(0) for p in ([g["arcs"]] if g["type"] == "Polygon" else g["arcs"])]).intersection(near)) for g in SRC["objects"]["counties"]["geometries"] if g["properties"]["COUNTYCODE"] in ID]
    assert len(fs) == 21
else: fs = [(f["properties"]["iso_3166_2"], shape(f["geometry"]).buffer(0)) for f in SRC["features"] if f["properties"]["iso_a2"] == CC]
if CC == "TH": fs = [(c, g.union(Point(98.774, 7.738).buffer(.035)) if c == "TH-81" else g) for c, g in fs] # 자료에 없는 피피섬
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
gs = list(shapely.coverage_simplify([g for _, g in fs], .006 * FINE)); net = linemerge(unary_union([g.boundary for g in gs])); own = [[] for _ in gs]; tree = shapely.STRtree(gs)
for c in polygonize(unary_union([curve(l) for l in net.geoms])):
    i = max(tree.query(c), key=lambda i: c.intersection(gs[i]).area, default=None)
    if i is not None and c.intersection(gs[i]).area > c.area * .4: own[i].append(c)
gs = [g.buffer(0) for g in shapely.set_precision(shapely.coverage_simplify([unary_union(o) for o in own], .002 * FINE), 1e-4)]
prefs, out = {}, []
polys = lambda g: [p for p in getattr(g, "geoms", [g]) if p.geom_type == "Polygon"]
rnd = lambda v: [rnd(x) for x in v] if isinstance(v, (list, tuple)) else round(v, 4)
for (code, _), g in sorted(zip(fs, gs), key=lambda x: x[0][0]):
    ps = polys(g); big = max(ps, key=lambda p: p.area); g = shapely.MultiPolygon([p for p in ps if p.area > .0008 * FINE ** 2 or p is big]); at = polylabel(big, .01)
    if code == "VN-47": at = Point(105.05, 9.95) # 섬이 아니라 본토
    name = NAME.get(code, R[code]["n"]); prefs[code] = g
    R[code].update(n=name, b=rnd(g.bounds), c=rnd([at.x, at.y]))
    out.append({"type": "Feature", "properties": {"code": code, "name": name, "parent": CC, "lx": rnd(at.x), "ly": rnd(at.y)}, "geometry": {"type": "MultiPolygon", "coordinates": rnd(mapping(g)["coordinates"])}})
dump = lambda j, f: (open(f, "w").write(json.dumps(j, ensure_ascii=False, separators=(",", ":"))), print(f))
if CC == "TW": R["TW"].update(b=[119.35, 21.88, 122.02, 25.31]) # 진먼은 멀어서 첫 화면에서 뺌
dump({"type": "FeatureCollection", "features": out}, f"{A1}{CC}.json"); dump(index, "public/geo/index.json")
block = re.search(rf'land\("{CC}".*?zones: \[(.*?)\n    \],', open("src/geo/lands.ts").read(), re.S)[1]; edge = []; left = set(prefs)
for name, codes in re.findall(r'\["([^"]+)", "[^"]+", \[[^\]]+\], "([^"]+)"\]', block):
    codes = [f"{CC}-{c}" for c in codes.split()]; left -= set(codes)
    u = unary_union([prefs[c].buffer(.004) for c in codes]).buffer(-.004).simplify(.003 * FINE)
    edge.append({"type": "Feature", "properties": {"code": f"{CC}:{name}"}, "geometry": {"type": "MultiLineString", "coordinates": [[rnd(c) for c in p.exterior.coords] for p in polys(u) if p.area > .002 * FINE ** 2]}})
assert not left, left
dump({"type": "FeatureCollection", "features": edge}, f"{A1}{CC}-edge.json")
cf = "public/geo/world/cities.json"; cities = json.load(open(cf)); have = {c[0] for c in cities if c[2] == CC}
for t in CITY[CC].split("|"):
    ko, en, x, y = t.split(" ")
    if ko not in have: cities.append([ko, en.replace("_", " "), CC, float(x), float(y)])
dump(cities, cf)
