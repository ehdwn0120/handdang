# 해외 식당·카페를 성·현별 파일로: python3 scripts/build-food.py vn|tw|th <vn.jsonl>   (vn.jsonl은 Overture Maps places 2026-12-16.0에서 많이 가는 도시의 그 나라 식당만 뽑은 것. 줄 모양은 build-jpfood.py와 같음)
#  결과 public/geo/vn/1/DN.json = {x, y, rows: "이름|한글 소리|경도|위도|종류|알려진 정도\n…"}
import importlib, json, math, os, re, sys
from multiprocessing import Pool
from collections import defaultdict
import numpy as np, shapely
from shapely.geometry import shape
CC = sys.argv[1]; OUT = f"public/geo/{CC}/1"
R = importlib.import_module(f"read_{CC}"); read, clean, flat, PLAIN = R.read, R.clean, R.flat, R.PLAIN
MIN = {"vn": .75, "tw": .8, "th": .8}[CC]
# 종류 번호는 src/lib/shops.ts KIND와 같게
RULE = [(14, "seafood"), (19, "taiwan"), *([(20, "thai")] if CC == "th" else []), (17, "vietnamese|soup"), (13, "korean"), (12, "chinese|dim_sum"), (18, "thai|indian|asian|indonesian|malaysian"), (1, "ramen"), (2, "sushi|japanese"), (4, "barbecue|steak|bbq"), (7, "bakery|cupcake|sandwich"), (8, "dessert|ice_cream|frozen|candy"), (10, "burger|fast_food|chicken"), (11, "italian|pizza|french|american|european|mediterranean|mexican|spanish|western"), (6, "coffee|cafe|tea"), (9, "bar|pub|brewery")]
kind = lambda cat, sub: next((i for i, r in RULE if re.search(r, sub or "")), None) or next((i for i, r in RULE if re.search(r, cat or "")), 0)

P = [(f["properties"]["code"][3:], shape(f["geometry"])) for f in json.load(open(f"public/geo/world/a1/{CC.upper()}.json"))["features"]]
WANT = re.compile("|".join(re.escape(w) for l in open(f"scripts/{CC}-eats.txt") for w in l.split("|")[3].split(";"))) # 널리 알려진 집은 자료가 조금 부실해도 남김
rows = [r for r in map(json.loads, open(sys.argv[2])) if (r[4] >= MIN or r[4] >= .7 and WANT.search(r[0])) and not re.search("public_|internet", f"{r[2]}{r[3]}")]
x, y = np.array([r[5] for r in rows]), np.array([r[6] for r in rows]); at = np.full(len(rows), "", object)
for near in (0, .02): # 바닷가 가게는 조금 넉넉히
    for c, g in P: at[(at == "") & shapely.contains_xy(g.buffer(near), x, y)] = c
by = defaultdict(list); [by[c].append(r) for r, c in zip(rows, at) if c]
os.makedirs(OUT, exist_ok=True)
def one(c):
    if len(by[c]) < 80: return
    seen, keep = defaultdict(list), []
    for n, _, cat, sub, conf, lng, lat, _, src in sorted(by[c], key=lambda r: (not WANT.search(r[0]), -r[4], len(r[0])))[:24000]: # 방콕처럼 많은 곳은 확실한 것부터
        n = clean(n); k = re.sub(r"\W", "", flat(n))
        if not 2 <= len(n) <= 40 or not re.search(r"[^\W\d]", n) or n.lower() in PLAIN or any(math.hypot((a - lng) * 105, (b - lat) * 111) < .15 for a, b in seen[k]): continue
        seen[k].append((lng, lat)); keep.append((n, read(n), lng, lat, kind(cat, sub), min(9, round((conf - .7) * 30))))
    x0, y0 = min(r[2] for r in keep), min(r[3] for r in keep)
    json.dump({"x": round(x0, 5), "y": round(y0, 5), "rows": "\n".join(f"{n}|{ko}|{round((a - x0) * 1e4)}|{round((b - y0) * 1e4)}|{k}|{p}" for n, ko, a, b, k, p in keep)}, open(f"{OUT}/{c}.json", "w"), ensure_ascii=False, separators=(",", ":"))
    print(c, len(by[c]), "→", len(keep), os.path.getsize(f"{OUT}/{c}.json") // 1024, "KB", flush=True)
with Pool(3) as t: t.map(one, sorted(by, key=lambda c: -len(by[c])), chunksize=1)
