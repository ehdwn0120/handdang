# 입체 지도 그림(전국·경북)에 독도를 넣음. 실제 크기로는 점보다 작아서 울릉도 그림을 줄여 두 섬(서도·동도)으로 키워 그림
# 실행: python3 scripts/add-dokdo.py (그림을 새로 만든 뒤 한 번만)
import json, math
import numpy as np
from PIL import Image

EAST, AT = 132.05, (131.8665, 37.2415)
merc = lambda lat: math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))
for key, code, size in [("kr", "KR-47", 1.35), ("47", "KR-47940", .7)]:
    p = f"public/geo/clay/{key}"
    meta = json.load(open(p + ".json")); (w, n), (e, _), (_, s), _ = meta["at"]
    if e > 131.9: print(key, "이미 있음"); continue
    art, ids = Image.open(p + ".webp").convert("RGBA"), Image.open(p + "-id.png")
    W, H = art.size; per = W / (e - w); W2 = round((EAST - w) * per); e2 = w + W2 / per
    a, i = Image.new("RGBA", (W2, H)), Image.new("L", (W2, H)); a.paste(art, (0, 0)); i.paste(ids, (0, 0))
    x = lambda lng: round((lng - w) * per); y = lambda lat: round((merc(n) - merc(lat)) / (merc(n) - merc(s)) * H)
    k = meta["codes"].index(code) + 1; I = np.array(ids)
    ys, xs = np.nonzero(I[y(37.62):y(37.4), x(130.7):x(131.0)]); ox, oy = x(130.7), y(37.62)
    m = 14 # 그림자까지
    box = (ox + xs.min() - m, max(0, oy + ys.min() - m), min(W, ox + xs.max() + m), oy + ys.max() + m)
    isle, mask = art.crop(box), Image.fromarray(((I[box[1]:box[3], box[0]:box[2]] == k) * 255).astype("uint8"))
    print(key, (W, H), "->", W2, "울릉도", isle.size)
    cx, cy = x(AT[0]), y(AT[1]); iw = (xs.max() - xs.min())
    for dx, dy, f in [(-.42, -.12, size), (.42, .2, size * .82)]: # 서도, 동도
        z = (max(1, round(isle.width * f)), max(1, round(isle.height * f)))
        pos = (round(cx + dx * iw * size - z[0] / 2), round(cy + dy * iw * size - z[1] / 2))
        a.alpha_composite(isle.resize(z, Image.LANCZOS), pos)
        i.paste(k, pos, mask.resize(z, Image.NEAREST))
    a.save(p + ".webp", quality=92, method=6); i.save(p + "-id.png", optimize=True)
    meta["at"] = [[w, n], [round(e2, 5), n], [round(e2, 5), s], [w, s]]
    json.dump(meta, open(p + ".json", "w"), ensure_ascii=False, separators=(",", ":"))
