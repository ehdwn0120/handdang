# 우리나라 지도의 매끈한 땅: 이웃끼리 같은 선을 나눠 갖게 한 채로 경계를 둥글게 폄 (모양 규칙은 art/map.py와 같음)
# 실행: python3 scripts/build-smooth.py
# 결과: public/geo/clay/kr-v.json(전국), <시·도>-v.json. 구로 나뉜 시는 한 덩어리(KR-41:수원시), 섬은 테두리를 얇게 하려고 isle로 따로 (이름 자리 lx는 한 곳에 하나)
import json, math, re, sys, warnings
import numpy as np, shapely
from shapely.geometry import LineString, Point, Polygon, shape
from shapely.ops import linemerge, polygonize, polylabel, unary_union
warnings.filterwarnings("ignore")

SM, LEAST = .15, .0015
NAME_AT = {"KR-28720": (126.45979, 37.25411)}  # 옹진군: 가장 큰 섬(백령도)은 처음 화면 밖이라 가까운 영흥도에
fwd = lambda g: shapely.transform(g, lambda p: np.column_stack([np.radians(p[:, 0]), np.log(np.tan(np.pi / 4 + np.radians(p[:, 1]) / 2))]))
inv = lambda x, y: [round(math.degrees(x), 5), round(math.degrees(2 * math.atan(math.exp(y)) - math.pi / 2), 5)]
polys = lambda g: [p for p in getattr(g, "geoms", [g]) if p.geom_type == "Polygon" and not p.is_empty]
lines = lambda g: [l for l in getattr(g, "geoms", [g]) if l.geom_type in ("LineString", "LinearRing") and l.length > 0]

def curve(l):
    p = np.array(l.coords); closed = (p[0] == p[-1]).all()
    for _ in range(4):
        q = np.empty((2 * len(p) - 2, 2)); q[0::2] = .75 * p[:-1] + .25 * p[1:]; q[1::2] = .25 * p[:-1] + .75 * p[1:]
        p = np.vstack([q, q[:1]]) if closed else np.vstack([p[:1], q[1:-1], p[-1:]])
    return LineString(p)

def pebble(p):
    """작은 섬은 조약돌처럼 둥글게"""
    for h in (.34, .28, .22, .16, .1)[0 if p.area < .15 else 3:]:
        q = p.buffer(-math.sqrt(p.area) * h).buffer(math.sqrt(p.area) * h)
        if q.area > p.area * .6: return max(polys(q), key=lambda x: x.area)
    return p

def build(src, out):
    raw = [(f["properties"], shape(f["geometry"]).buffer(0)) for f in json.load(open(src))["features"]]
    by = {}
    for pr, g in raw:
        city = re.match(r"(.+시).+구$", pr["name"]) if re.match(r"KR-\d{5}$", pr["code"]) else None
        by.setdefault(f"{pr['parent']}:{city[1]}" if city else pr["code"], []).append((city[1] if city else pr["name"], pr, fwd(g)))
    codes = list(by); G = [unary_union([g for _, _, g in v]) for v in by.values()]
    main = max(polys(unary_union([g.buffer(1e-5) for g in G])), key=lambda p: p.area).bounds
    k = 9 / max(main[2] - main[0], main[3] - main[1])
    G = [shapely.transform(g, lambda p: p * k) for g in G]
    gs = list(shapely.coverage_simplify(G, SM))
    net = unary_union([g.boundary for g in gs]); net = net if net.geom_type == "LineString" else linemerge(net)
    own = [[] for _ in gs]
    for c in polygonize(unary_union([curve(l) for l in lines(net)])):
        a = [c.intersection(g).area for g in gs]; i = max(range(len(a)), key=a.__getitem__)
        if a[i] > c.area * .4: own[i].append(c)
    land = [unary_union(o) for o in own]; whole = polys(unary_union(land)); big = max(p.area for p in whole)
    # 이웃도 섬도 아닌 콩알만 한 빈틈은 메움
    def fill(p):
        return Polygon(p.exterior, [r for r in p.interiors if Polygon(r).area > .02 or any(g.intersection(Polygon(r)).area > 1e-6 for g in land)])
    alone = [p for p in whole if p.area < big * .05]
    fs = []
    for code, v, g in zip(codes, by.values(), land):
        assert not g.is_empty, code
        ps = [fill(p) for p in polys(g)]; lone = lambda p: any(abs(p.area - a.area) < 1e-6 and p.intersects(a) for a in alone)
        isles = [pebble(p) for p in ps if lone(p) and p.area >= LEAST]; body = [p for p in ps if not lone(p) and p.area >= LEAST / 5]
        if not body: body, isles = sorted(isles, key=lambda p: -p.area)[:1], sorted(isles, key=lambda p: -p.area)[1:]
        assert body, code
        small = all(lone(p) and p.area < .3 for p in ps)   # 울릉군처럼 섬뿐인 곳
        name = v[0][0]; at = Point(fwd(Point(*(sum(q[x] for _, q, _ in v) / len(v) for x in ("lx", "ly")))).coords[0]); at = Point(at.x * k, at.y * k)
        top = max(body, key=lambda p: p.area)
        if not any(p.buffer(-.04).contains(at) for p in body + isles): at = polylabel(top, .01)
        lx, ly = NAME_AT.get(code) or inv(at.x / k, at.y / k)
        if code == "KR-47" or code == "KR-47940":   # 독도: 실제 크기로는 점보다 작아서 제자리에 키워 그림 (서도, 동도)
            d = fwd(Point(131.8665, 37.2415)); r = .075 if code == "KR-47" else .16
            for dx, dy, f in ((-1.25, .35, 1), (1.25, -.6, .82)):
                e = shapely.affinity.scale(Point(d.x * k + dx * r, d.y * k + dy * r).buffer(r * f), 1.05, .92); isles.append(e)
        geo = lambda q: {"type": "MultiPolygon", "coordinates": [[[inv(x / k, y / k) for x, y in r.coords] for r in (p.exterior, *p.interiors)] for p in map(shapely.geometry.polygon.orient, q)]}
        fs.append({"type": "Feature", "properties": {"code": code, "name": name, "lx": lx, "ly": ly, **({"isle": 1} if small else {})}, "geometry": geo(body)})
        if isles: fs.append({"type": "Feature", "properties": {"code": code, "isle": 1}, "geometry": geo(isles)})
    json.dump({"type": "FeatureCollection", "features": fs}, open(out, "w"), ensure_ascii=False, separators=(",", ":"))
    import os; print(out, len(codes), "곳", os.path.getsize(out) // 1024, "KB")

import shapely.affinity
kr, to = "public/geo/kr/", "public/geo/clay/"
build(kr + "sido.json", to + "kr-v.json")
for s in "11 12 26 27 28 30 31 36 41 43 44 47 48 50 51 52".split():
    build(f"{kr}sgg/KR-{s}{'-zones' if s == '50' else ''}.json", f"{to}{s}-v.json")
