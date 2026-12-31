# 널리 알려진 해외 식당·카페 위치: python3 scripts/build-eats.py jp|vn   (build-jpfood.py·build-vnfood.py가 만든 현별 목록에서 그 동네의 같은 이름 가게를 찾음. 없으면 넣지 않음. 자리 뒤의 셋째 수는 이만큼 km까지 봄)
import json, math, sys, unicodedata
CC = sys.argv[1]; O = f"public/geo/{CC}/1/"; flat = lambda s: "".join(unicodedata.normalize("NFKC", s).lower().split()); files = {}; out = []; miss = []
for l in open(f"scripts/{CC}-eats.txt").read().strip().split("\n"):
    p, ko, also, ja, food, at = l.split("|"); x, y, far = [*map(float, at.split(",")), 1.6][:3]; want = [flat(w) for w in ja.split(";")]
    if p not in files:
        j = json.load(open(f"{O}{p}.json")); files[p] = [(r[0], flat(r[0]), j["x"] + int(r[2]) / 1e4, j["y"] + int(r[3]) / 1e4) for r in (l.split("|") for l in j["rows"].split("\n"))]
    c = sorted((math.hypot((a - x) * 91, (b - y) * 111) + .02 * max(0, len(f) - 14), n, a, b) for n, f, a, b in files[p] if any(w in f for w in want))
    if not c or c[0][0] > far: miss.append((p, ko, [(round(d, 1), n) for d, n, *_ in c[:4]])); continue
    d, n, a, b = c[0]; out.append([ko, also, n, p, round(a, 4), round(b, 4), food]); print(p, ko, "←", n, f"{d:.2f}km")
json.dump(out, open(O + "eats.json", "w"), ensure_ascii=False, separators=(",", ":"))
print("\n".join(f"못 찾음 {m}" for m in miss)); print("모두", len(out))
