# 태국 가게 이름을 한글로 (build-food.py에서 씀): 태국 글자 → 소리(tltk) → 외래어 표기법 태국어 표.   pip install tltk
import re, unicodedata, functools
import tltk
flat = lambda s: unicodedata.normalize("NFC", s).lower()
CHO, JUNG, END = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ", "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ", {"": 0, "p": 17, "t": 19, "k": 1, "m": 16, "n": 4, "ŋ": 21, "ʔ": 0}
HEAD = {"pʰ": "ㅍ", "tʰ": "ㅌ", "cʰ": "ㅊ", "kʰ": "ㅋ", "p": "ㅃ", "t": "ㄸ", "c": "ㅉ", "k": "ㄲ", "b": "ㅂ", "d": "ㄷ", "f": "ㅍ", "s": "ㅅ", "h": "ㅎ", "m": "ㅁ", "n": "ㄴ", "ŋ": "ㅇ", "l": "ㄹ", "r": "ㄹ", "w": "ㅇ", "j": "ㅇ", "ʔ": "ㅇ"}
V = {"a": "ㅏ", "e": "ㅔ", "ɛ": "ㅐ", "i": "ㅣ", "o": "ㅗ", "ɔ": "ㅗ", "ᴐ": "ㅗ", "u": "ㅜ", "ɯ": "ㅡ", "ɤ": "ㅓ", "ə": "ㅓ"}
Y = {"ㅏ": "ㅑ", "ㅓ": "ㅕ", "ㅗ": "ㅛ", "ㅜ": "ㅠ", "ㅐ": "ㅒ", "ㅔ": "ㅖ"}; W = {"ㅏ": "ㅘ", "ㅓ": "ㅝ", "ㅐ": "ㅙ", "ㅔ": "ㅞ", "ㅣ": "ㅟ"}
SYL = re.compile(r"([ptck]ʰ|[ptckbdfshmnŋlrwjʔ])([lrw])?([aeɛioɔᴐuɯɤə])ː?(a)?([ptkmnŋʔwj])?\d?$")
put = lambda c, j, e="": chr(0xAC00 + (CHO.index(c) * 21 + JUNG.index(j)) * 28 + END[e])
def syllable(s):
    m = SYL.match(s)
    if not m: return None
    h, mid, v, a, e = m.groups(); e = e or ""; tail = {"j": "이", "w": "오" if v in "aɛ" else "우"}.get(e, ""); e = "" if tail else e; c, j, out = HEAD[h], V[v], ""
    if mid in ("l", "r"): out, c = put(c, "ㅡ") if mid == "r" else chr(ord(put(c, "ㅡ")) + 8), "ㄹ" # 쁘라, 끌랑
    if mid == "w" or h == "w": j = W.get(j, j)
    if h == "j": j = Y.get(j, j)
    return out + (put(c, j) + put("ㅇ", "ㅏ", e) if a else put(c, j, e)) + tail
# 한국에서 굳은 말
SAY = dict(x.split("=") for x in """ร้านอาหารตามสั่ง=식당|ร้านอาหาร=식당|ครัว=크루아|ก๋วยเตี๋ยวเรือ=보트누들|ก๋วยเตี๋ยว=쌀국수|ข้าวมันไก่=카오만까이|ข้าวซอย=카오소이|ข้าวต้ม=카오똠|ข้าวหมูแดง=카오무댕|ข้าวขาหมู=카오카무|ส้มตำ=쏨땀|ผัดไทย=팟타이|ผัดไท=팟타이|ต้มยำกุ้ง=똠얌꿍|หมูกระทะ=무까따|หมูปิ้ง=무삥|ชาบู=샤부|สุกี้=수끼|ซีฟู้ด=씨푸드|กาแฟ=카페|คาเฟ่=카페|คาเฟ=카페|คอฟฟี่=커피|เบเกอรี่=베이커리|ชานม=밀크티|ชาไทย=타이티|ตลาด=딸랏|กรุงเทพ=방콕|เชียงใหม่=치앙마이|เชียงราย=치앙라이|ภูเก็ต=푸켓|พัทยา=파타야|หัวหิน=후아힌|สมุย=사무이|กระบี่=끄라비|เจ๊ไฝ=쩨파이|ทิพย์สมัย=팁싸마이|สมบูรณ์โภชนา=쏨분 씨푸드|สตาร์บัคส์=스타벅스|เซเว่น=세븐|พิซซ่า=피자|บุฟเฟ่ต์=뷔페|บุฟเฟต์=뷔페""".split("|"))
SAY.update({"restaurant": "레스토랑", "cafe": "카페", "café": "카페", "coffee": "커피", "starbucks": "스타벅스", "seafood": "씨푸드", "thai": "타이", "bangkok": "방콕", "chiang mai": "치앙마이", "phuket": "푸켓", "pattaya": "파타야", "samui": "사무이", "krabi": "끄라비", "hua hin": "후아힌", "pad thai": "팟타이", "phad thai": "팟타이", "kitchen": "키친", "bar": "바", "bakery": "베이커리", "massage": "마사지", "garden": "가든", "house": "하우스", "beach": "비치", "bistro": "비스트로", "pizza": "피자", "noodle": "누들", "noodles": "누들", "rooftop": "루프탑", "mcdonald's": "맥도날드", "kfc": "케이에프씨", "burger king": "버거킹", "mk restaurants": "엠케이 수끼", "after you": "애프터유", "cafe amazon": "카페 아마존", "sushi": "스시", "steak": "스테이크", "grill": "그릴", "tea": "티", "the": "더"})
SAID = re.compile("|".join(re.escape(a) if re.search("[ก-๛]", a) else rf"(?<![\w]){re.escape(a)}(?![\w])" for a in sorted(SAY, key=len, reverse=True)))
PLAIN = {"ก๋วยเตี๋ยว", "ก๋วยเตี๋ยวเรือ", "ส้มตำ", "ร้านอาหาร", "ร้านอาหารตามสั่ง", "อาหารตามสั่ง", "ตามสั่ง", "ข้าวมันไก่", "ข้าวแกง", "ร้านกาแฟ", "กาแฟ", "กาแฟสด", "กาแฟโบราณ", "หมูกระทะ", "ผัดไทย", "ชานมไข่มุก", "ร้านเหล้า", "โรตี", "ลูกชิ้น", "restaurant", "cafe", "coffee", "bar", "bakery", "thai food", "seafood", "coffee shop", "street food", "pad thai", "food court", "canteen", "โรงอาหาร"}
@functools.lru_cache(None)
def thai(t):
    try: ss = re.findall(r"[^\s.<>/~|^]+", re.sub(r"<[^>]*>", " ", tltk.nlp.th2ipa(t)))
    except Exception: return ""
    out = [syllable(s) for s in ss]; return "".join(out) if out and all(out) else ""
def read(name):
    s = re.sub(r"^ร้าน(?!อาหาร)", "", flat(name)); out, i = [], 0
    if not re.search("[ก-๛]", s): # 영어 이름: 모두 아는 말일 때만 (섞이면 보기 흉함. 찾는 건 영어 소리로도 됨)
        ws = re.findall(r"[\w'가-힣]+", SAID.sub(lambda m: SAY[m[0]], s)); return " ".join(ws) if ws and all(re.search("[가-힣]", w) for w in ws) else ""
    s = re.sub(r"[a-z][\w'&.]*", " ", s); eng = " ".join(re.findall(r"[a-z][a-z']+", flat(name)))
    for m in [*SAID.finditer(s), None]:
        for w in re.findall(r"[ก-๛]+|\d+", s[i:m.start() if m else None]): 
            k = w if w.isdigit() else thai(w)
            if not k: return eng if len(eng) > 3 else ""
            out.append(k)
        if m: out.append(SAY[m[0]]); i = m.end()
    k = " ".join(out)
    if k in ("카페", "식당", "레스토랑", "쌀국수", "커피", "베이커리") and eng: return read(eng) or eng # ร้านกาแฟ The Foresta처럼 진짜 이름은 영어
    k = " ".join(out); return k + (f";{eng}" if len(eng) > 3 else "")
def clean(n):
    n = unicodedata.normalize("NFC", n).replace("|", " "); n = re.sub(r"[(\[].*?[)\]]", " ", n)
    n = re.split(r"\s[-–—:/]\s|[,/]|\s?@|สาขา", n)[0]; n = re.sub(r"[^\w\s'’&.+\-\u0e00-\u0e7f]", " ", n); return re.sub(r"\s+", " ", n).strip(" -.&")
for w, k in {"ก๋วยเตี๋ยวเรือ": "보트누들", "ประตูน้ำ": "쁘라뚜남", "ข้าวซอยแม่สาย": "카오소이 매사이", "Cafe Amazon": "카페 아마존"}.items(): assert read(w) == k, (w, read(w))
