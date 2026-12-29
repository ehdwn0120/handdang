# 일본 식당·카페를 현별 파일로: python3 scripts/build-jpfood.py <jp.jsonl> [현 번호 …]   (pip install sudachipy sudachidict_core pykakasi shapely numpy)
#  jp.jsonl = Overture Maps places 2026-12-16.0에서 일본 식당만 뽑은 것. 한 줄에 [이름, [[언어, 이름]…], 종류, 자세한 종류, 확실함, 경도, 위도, 도시, [자료 낸 곳…]]
#  결과 public/geo/jp/1/27.json = {x, y, rows: "이름|한글 소리|경도|위도|종류|알려진 정도\n…"} (경도·위도는 x, y에서 1만분의 1도)
import json, math, os, re, sys, unicodedata
from collections import defaultdict
import numpy as np, shapely
from shapely.geometry import shape
from sudachipy import dictionary
import pykakasi
KKS, SD = pykakasi.kakasi(), dictionary.Dictionary().create()
OUT = "public/geo/jp/1"
KIND = ["식당", "라멘 식당", "초밥 식당", "우동·소바 식당", "고기 식당", "이자카야 식당", "카페", "빵집·베이커리", "디저트 카페", "술집", "햄버거·패스트푸드", "양식 식당", "중식 식당", "한식 식당", "해산물 식당", "카레 식당", "오코노미야키 식당"]
RULE = [(16, "okonomiyaki|takoyaki|teppanyaki"), (1, "ramen|noodle"), (2, "sushi"), (3, "udon|soba"), (4, "yakiniku|barbecue|steak|yakitori|bbq"), (5, "izakaya"), (15, "curry|indian"), (13, "korean"), (12, "chinese|dim_sum|taiwan"), (14, "seafood|fish"), (10, "burger|fast_food|fried_chicken|sandwich|pizza"), (8, "dessert|ice_cream|cake|candy|patisserie|pancake|donut"), (7, "bakery"), (6, "cafe|coffee|tea"), (9, "^bar$|pub|brewery|wine|cocktail|beer"), (11, "italian|french|european|spanish|american|mexican|western")]
# 한국에서 부르는 이름이 일본어 소리와 다른 말
SAY = {"スターバックス": "스타벅스", "スターバックスコーヒー": "스타벅스커피", "マクドナルド": "맥도날드", "ケンタッキーフライドチキン": "케이에프씨", "ミスタードーナツ": "미스터도넛", "タリーズ": "탈리스", "バーガーキング": "버거킹", "モスバーガー": "모스버거", "ブルーボトルコーヒー": "블루보틀커피", "コーヒー": "커피", "珈琲": "커피", "コーヒ": "커피", "コーヒーハウス": "커피하우스", "珈琲店": "커피점", "レストラン": "레스토랑", "本店": "본점", "支店": "지점", "カフェ": "카페", "ハンバーガー": "햄버거", "バーガー": "버거", "ケーキ": "케이크", "ホテル": "호텔", "ピザ": "피자", "チキン": "치킨", "ステーキ": "스테이크", "パスタ": "파스타", "カレー": "카레", "韓国": "한국", "韓国料理": "한국요리", "サブウェイ": "서브웨이", "ドミノ・ピザ": "도미노피자", "ドミノピザ": "도미노피자", "ピザハット": "피자헛", "鳥貴族": "토리키조쿠", "一風堂": "잇푸도", "一蘭": "이치란", "蘭州": "란슈", "人類みな麺類": "인류모두면류", "うどん": "우동", "饂飩": "우동"}
# 낱말로 쪼개지기 전에 바꿔 둘 말
PRE = {"ジャッキーステーキハウス": " 잭스 스테이크 하우스 ", "牛かつ": "ギュウカツ", "牛カツ": "ギュウカツ", "神座": "カムクラ", "人類みな麺類": " 인류모두면류 ", "総本店": " 총본점", "スターバックスコーヒー": "スターバックス", "ケンタッキーフライドチキン": " 케이에프씨 ", "マクドナルド": " 맥도날드 "}
def pre(n):
    for a, b in PRE.items(): n = n.replace(a, b)
    return n
KANA = {}
for row, ch in {"아이우에오": "アイウエオ", "카키쿠케코": "カキクケコ", "사시스세소": "サシスセソ", "타치츠테토": "タチツテト", "나니누네노": "ナニヌネノ", "하히후헤호": "ハヒフヘホ", "마미무메모": "マミムメモ", "라리루레로": "ラリルレロ", "가기구게고": "ガギグゲゴ", "자지즈제조": "ザジズゼゾ", "다지즈데도": "ダヂヅデド", "바비부베보": "バビブベボ", "파피푸페포": "パピプペポ", "야유요와오": "ヤユヨワヲ"}.items(): KANA.update(zip(ch, row))
for i, c in enumerate("キシチニヒミリギジビピ"):
    for a, b in zip("ャュョ", [("캬", "샤", "차", "냐", "햐", "먀", "랴", "갸", "자", "뱌", "퍄"), ("큐", "슈", "추", "뉴", "휴", "뮤", "류", "규", "주", "뷰", "퓨"), ("쿄", "쇼", "초", "뇨", "효", "묘", "료", "교", "조", "뵤", "표")]): KANA[c + a] = b[i]
KANA.update({"ファ": "파", "フィ": "피", "フェ": "페", "フォ": "포", "ティ": "티", "ディ": "디", "トゥ": "투", "ドゥ": "두", "ウィ": "위", "ウェ": "웨", "ウォ": "워", "チェ": "체", "シェ": "셰", "ジェ": "제", "デュ": "듀", "ヴ": "부", "ヴァ": "바", "ヴィ": "비", "ヴェ": "베", "ヴォ": "보", "ツァ": "차", "ァ": "아", "ィ": "이", "ゥ": "우", "ェ": "에", "ォ": "오", "ャ": "야", "ュ": "유", "ョ": "요", "ヮ": "와", "ヶ": "가", "ヵ": "카"})
def tail(o, j): # 받침 붙이기 (ㄴ 4, ㅅ 19)
    if o and "가" <= o[-1] <= "힣" and (ord(o[-1]) - 0xAC00) % 28 == 0: return o[:-1] + chr(ord(o[-1]) + j)
    return o + ("응" if j == 4 else "")
def hangul(kana):
    k = "".join(chr(ord(c) + 96) if "ぁ" <= c <= "ゖ" else c for c in kana); o = ""; i = 0
    while i < len(k):
        two, c = k[i:i + 2], k[i]
        if len(two) == 2 and two in KANA: o += KANA[two]; i += 2; continue
        prev = o and "가" <= o[-1] <= "힣" and (ord(o[-1]) - 0xAC00) % 588 // 28
        if c == "ン": o = tail(o, 4)
        elif c == "ッ": o = tail(o, 19)
        elif c == "ー" or (o and (ord(o[-1]) - 0xAC00) % 28 == 0 and ((c == "ウ" and prev in (8, 12, 13, 17)) or (c == "オ" and prev in (8, 12)))): pass # 긴소리는 적지 않음
        else: o += KANA.get(c, c if c.isalnum() else " ")
        i += 1
    return o
def read(name):
    o = ""; m = SD.tokenize(pre(name))
    for i, t in enumerate(m):
        s, p = t.surface(), t.part_of_speech()
        if s in SAY: o += (" " if i and s in ("本店", "支店") else "") + SAY[s]; continue
        if s == "店" and i == len(m) - 1: o += "점"; continue
        if re.fullmatch("[가-힣]+", s): o += s; continue
        if not s.strip() or p[0] in ("補助記号", "空白"): o += " "; continue
        if re.fullmatch(r"[\x21-\x7e]+", s): o += s; continue
        o += (" " if i and p[2] == "地名" else "") + hangul(t.reading_form() or s)
    return re.sub(r"\s+", " ", o).strip()
def read2(name):
    try: return re.sub(r"\s+", " ", hangul("".join(x["hira"] for x in KKS.convert(pre(name))))).strip()
    except IndexError: return "" # pykakasi가 못 읽는 글자
def clean(n):
    n = unicodedata.normalize("NFKC", n).replace("|", " ")
    n = re.sub(r"[(【\[〔<〈《].*?[)】\]〕>〉》]", " ", n); return re.sub(r"\s+", " ", n).strip()
def kind(cat, sub):
    for i, r in RULE:
        if re.search(r, sub or "") or re.search(r, cat or ""): return i
    return 0
if __name__ == "__main__":
    want = sys.argv[2:]
    prefs = [(f["properties"]["code"][3:], shape(f["geometry"]).buffer(0)) for f in json.load(open("public/geo/world/a1/JP.json"))["features"]]
    rows = [json.loads(l) for l in open(sys.argv[1])]
    x, y = np.array([r[5] for r in rows]), np.array([r[6] for r in rows]); at = np.full(len(rows), "", object)
    for c, g in prefs: at[(at == "") & shapely.contains_xy(g, x, y)] = c
    miss = np.where(at == "")[0]; tree = shapely.STRtree([g for _, g in prefs]); near = tree.nearest(shapely.points(x[miss], y[miss]))
    for i, n in zip(miss, near): at[i] = prefs[n][0]
    os.makedirs(OUT, exist_ok=True); by = defaultdict(list)
    for r, c in zip(rows, at): by[c].append(r)
    for c in sorted(by):
        if want and c not in want: continue
        L = []
        for n, common, cat, sub, conf, lng, lat, _, src in by[c]:
            name = clean(n)
            if conf < 0.35 or not name or len(name) > 40 or re.search(r"バス停|駐車場|株式会社", name): continue
            ja = re.search(r"[ぁ-んァ-ヶ一-龠]", name)
            L.append([name, ja, kind(cat, sub), min(9, round(conf * 4) + 2 * (len(src) - 1) + (len(common) > 0)), lng, lat])
        # 같은 가게가 여러 번: 150m 안의 같은 이름은 가장 알려진 것 하나로
        L.sort(key=lambda r: (-r[3], len(r[0]))); seen = defaultdict(list); keep = []
        for r in L:
            r.append(read(r[0]) if r[1] else "")
            k = re.sub(r"[\s・.'’-]", "", (r[6] or r[0]).lower())
            if any(math.hypot((a - r[4]) * 91, (b - r[5]) * 111) < .15 for a, b in seen[k]): continue
            seen[k].append((r[4], r[5])); keep.append(r)
        x0, y0 = min(r[4] for r in keep), min(r[5] for r in keep); out = []
        for n, ja, k, pop, lng, lat, ko in keep:
            b = read2(n) if ja and re.search("[一-龠]", n) else ""
            if b and re.sub(r"\s|점$|텐$", "", b) != re.sub(r"\s|점$|텐$", "", ko): ko += ";" + b
            out.append(f"{n}|{ko}|{round((lng - x0) * 1e4)}|{round((lat - y0) * 1e4)}|{k}|{pop}")
        json.dump({"x": round(x0, 5), "y": round(y0, 5), "rows": "\n".join(out)}, open(f"{OUT}/{c}.json", "w"), ensure_ascii=False, separators=(",", ":"))
        print(c, len(by[c]), "→", len(out), os.path.getsize(f"{OUT}/{c}.json") // 1024, "KB", flush=True)
