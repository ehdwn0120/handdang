# 베트남 식당·카페를 성별 파일로: python3 scripts/build-vnfood.py <vn.jsonl>   (vn.jsonl은 Overture Maps places 2026-12-16.0에서 많이 가는 도시의 베트남 식당만 뽑은 것. 줄 모양은 build-jpfood.py와 같음)
#  결과 public/geo/vn/1/DN.json = {x, y, rows: "이름|한글 소리|경도|위도|종류|알려진 정도\n…"}
import json, math, os, re, sys, unicodedata
from collections import defaultdict
import numpy as np, shapely
from shapely.geometry import shape
OUT = "public/geo/vn/1"
# 종류 번호는 src/lib/shops.ts KIND와 같게
RULE = [(14, "seafood"), (17, "vietnamese|soup"), (13, "korean"), (12, "chinese|dim_sum|taiwan"), (18, "thai|indian|asian|indonesian|malaysian"), (1, "ramen"), (2, "sushi|japanese"), (4, "barbecue|steak|bbq"), (7, "bakery|cupcake|sandwich"), (8, "dessert|ice_cream|frozen|candy"), (10, "burger|fast_food|chicken"), (11, "italian|pizza|french|american|european|mediterranean|mexican|spanish|western"), (6, "coffee|cafe|tea"), (9, "bar|pub|brewery")]
kind = lambda cat, sub: next((i for i, r in RULE if re.search(r, sub or "")), None) or next((i for i, r in RULE if re.search(r, cat or "")), 0)

# ── 베트남어를 한글로 (외래어 표기법 베트남어 표) ──
HEAD = [("ngh", "ㅇ"), ("ng", "ㅇ"), ("nh", "ㄴy"), ("ch", "ㅉ"), ("tr", "ㅉ"), ("th", "ㅌ"), ("ph", "ㅍ"), ("kh", "ㅋ"), ("gh", "ㄱ"), ("gi", "ㅈ"), ("qu", "ㄲw"), ("b", "ㅂ"), ("c", "ㄲ"), ("k", "ㄲ"), ("d", "ㅈ"), ("đ", "ㄷ"), ("g", "ㄱ"), ("h", "ㅎ"), ("l", "ㄹ"), ("m", "ㅁ"), ("n", "ㄴ"), ("p", "ㅃ"), ("r", "ㄹ"), ("s", "ㅅ"), ("t", "ㄸ"), ("v", "ㅂ"), ("x", "ㅆ")]
CHO, JUNG = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ", "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ"
V = {"a": "ㅏ", "ă": "ㅏ", "â": "ㅓ", "e": "ㅔ", "ê": "ㅔ", "i": "ㅣ", "y": "ㅣ", "o": "ㅓ", "ơ": "ㅓ", "ô": "ㅗ", "u": "ㅜ", "ư": "ㅡ"}
END = {"": 0, "c": 1, "ch": 1, "n": 4, "nh": 4, "m": 16, "p": 17, "t": 19, "ng": 21}
Y = {"ㅏ": "ㅑ", "ㅓ": "ㅕ", "ㅗ": "ㅛ", "ㅜ": "ㅠ", "ㅐ": "ㅒ", "ㅔ": "ㅖ"}; W = {"ㅏ": "ㅘ", "ㅓ": "ㅝ", "ㅐ": "ㅙ", "ㅔ": "ㅞ", "ㅣ": "ㅟ"}
TONE = dict.fromkeys(map(ord, "\u0300\u0301\u0303\u0309\u0323"))
flat = lambda s: unicodedata.normalize("NFC", unicodedata.normalize("NFD", s.lower()).translate(TONE)) # 성조만 뗌: ở → ơ
SYL = re.compile(r"(ngh|ng|nh|ch|tr|th|ph|kh|gh|gi(?=[aăâeêoôơuư])|qu|[bcdđghklmnprstvx])?([aăâeêioôơuưy]{1,3})(ch|nh|ng|[cmnpt])?$")
PLAIN = {"bún chả", "phở", "phở bò", "phở gà", "bún bò", "bún bò huế", "bún", "bún riêu", "bún đậu", "bánh mì", "bánh mỳ", "bánh xèo", "bánh cuốn", "mì quảng", "cơm", "cơm tấm", "cơm gà", "cháo", "ốc", "lẩu", "bia hơi", "cafe", "cà phê", "cà phê đá", "coffee", "quán cafe", "quán ăn", "quán cơm", "quán nhậu", "nhà hàng", "restaurant", "hải sản", "trà sữa", "trà đá", "chè", "kem", "bakery", "pizza"}  # 음식 이름만 있는 곳은 어느 집인지 알 수 없음

def syllable(w):
    m = SYL.match(flat(w))
    if not m: return None
    h, vs, e = m[1] or "", m[2], m[3] or ""
    cho = dict(HEAD).get(h, "ㅇ"); glide = cho[1:]; cho = cho[0]
    js = [V[c] if i == 0 or c != "o" else "ㅗ" for i, c in enumerate(vs)]   # cao → 까오
    if len(js) > 1 and vs[0] == "o" and vs[1] in "aăe": js[0:2] = [W[js[1]]] if not glide else js[0:2]   # hoa → 화
    if vs[:2] in ("uy", "uê", "uâ", "uơ") and not glide: js[0:2] = [W[js[1]]]                         # huê → 훼
    if glide: js[0] = (Y if glide == "y" else W).get(js[0], js[0])
    out = [chr(0xAC00 + (CHO.index(cho if i == 0 else "ㅇ") * 21 + JUNG.index(j)) * 28) for i, j in enumerate(js)]
    out[-1] = chr(ord(out[-1]) + END[e]); return "".join(out)
# 한국에서 굳은 말
SAY = [("bánh mì", "반미"), ("bánh mỳ", "반미"), ("cà phê", "카페"), ("cà fê", "카페"), ("cafe", "카페"), ("café", "카페"), ("coffee", "커피"), ("bún chả", "분짜"), ("phở", "퍼"), ("nguyễn", "응우옌"), ("bánh xèo", "반쎄오"), ("mì quảng", "미꽝"), ("cơm gà", "껌가"), ("bún bò", "분보"), ("bún", "분"), ("giảng", "지앙"), ("chè", "째"), ("nhà hàng", "냐항"), ("quán", "꽌"), ("hội an", "호이안"), ("đà nẵng", "다낭"), ("đà lạt", "달랏"), ("nha trang", "나트랑"), ("phú quốc", "푸꾸옥"), ("sài gòn", "사이공"), ("hà nội", "하노이"), ("huế", "후에"),
  ("cộng cà phê", "콩카페"), ("highlands coffee", "하이랜드 커피"), ("pizza 4p's", "피자 포피스"), ("starbucks", "스타벅스"), ("phúc long", "푹롱"), ("trung nguyên", "쭝응우옌"), ("the coffee house", "더 커피하우스"), ("katinat", "카티낫"), ("lotteria", "롯데리아"), ("jollibee", "졸리비"), ("mcdonald's", "맥도날드"), ("kfc", "케이에프씨"), ("burger king", "버거킹"), ("gong cha", "공차"), ("king bbq", "킹 비비큐"), ("pizza", "피자"), ("restaurant", "레스토랑"), ("bar", "바"), ("bakery", "베이커리"), ("seafood", "씨푸드"), ("garden", "가든"), ("tea", "티"), ("house", "하우스")]
SAY.sort(key=lambda x: -len(x[0])); SAID = re.compile("|".join(rf"(?<!\w){re.escape(a)}(?!\w)" for a, _ in SAY))
ACCENT = re.compile("[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]")
def read(name):
    s = name.lower(); viet = bool(ACCENT.search(s)); s = SAID.sub(lambda m: dict(SAY)[m[0]], s)
    ws = [w if re.search("[가-힣]", w) else (viet and syllable(w)) or w for w in re.findall(r"[\w'’]+", s)]
    ok = sum(bool(re.search("[가-힣]", w)) for w in ws)
    return " ".join(ws) if ok and ok * 2 >= len(ws) else ""
def clean(n):
    n = unicodedata.normalize("NFC", n).replace("|", " - "); n = re.sub(r"[(\[【].*?[)\]】]", " ", n)
    n = re.split(r"\s[-–—:]\s|\s?,\s", n)[0]; n = re.sub(r"[^\w\s'’&.+\-/]", " ", n); return re.sub(r"\s+", " ", n).strip(" -.&")
if __name__ == "__main__":
    for w, k in {"Phở Thìn Bờ Hồ": "퍼 틴 버 호", "Bún Chả Hương Liên": "분짜 흐엉 리엔", "Bánh Mì Phượng": "반미 프엉", "Quán Bé Mặn": "꽌 베 만", "Hoa Sen Đỏ": "화 센 더"}.items(): assert read(w) == k, (w, read(w))
    P = [(f["properties"]["code"][3:], shape(f["geometry"]).buffer(.02)) for f in json.load(open("public/geo/world/a1/VN.json"))["features"]]
    rows = [r for r in map(json.loads, open(sys.argv[1])) if r[4] >= .75 and not re.search("public_|internet", f"{r[2]}{r[3]}")]
    x, y = np.array([r[5] for r in rows]), np.array([r[6] for r in rows]); at = np.full(len(rows), "", object)
    for c, g in P: at[(at == "") & shapely.contains_xy(g, x, y)] = c
    by = defaultdict(list); [by[c].append(r) for r, c in zip(rows, at) if c]
    os.makedirs(OUT, exist_ok=True)
    for c in sorted(by):
        if len(by[c]) < 80: continue
        seen, keep = defaultdict(list), []
        for n, _, cat, sub, conf, lng, lat, _, src in sorted(by[c], key=lambda r: (-r[4], len(r[0]))):
            n = clean(n); k = re.sub(r"\W", "", flat(n))
            if not 2 <= len(n) <= 40 or not re.search(r"[^\W\d]", n) or n.lower() in PLAIN or any(math.hypot((a - lng) * 105, (b - lat) * 111) < .15 for a, b in seen[k]): continue
            seen[k].append((lng, lat)); keep.append((n, read(n), lng, lat, kind(cat, sub), min(9, round((conf - .7) * 30))))
        x0, y0 = min(r[2] for r in keep), min(r[3] for r in keep)
        json.dump({"x": round(x0, 5), "y": round(y0, 5), "rows": "\n".join(f"{n}|{ko}|{round((a - x0) * 1e4)}|{round((b - y0) * 1e4)}|{k}|{p}" for n, ko, a, b, k, p in keep)}, open(f"{OUT}/{c}.json", "w"), ensure_ascii=False, separators=(",", ":"))
        print(c, len(by[c]), "→", len(keep), os.path.getsize(f"{OUT}/{c}.json") // 1024, "KB", flush=True)
