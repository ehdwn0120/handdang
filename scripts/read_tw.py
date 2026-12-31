# 대만 가게 이름을 한글로 (build-food.py에서 씀). 두 가지로 읽음: 중국어 소리(딩타이펑)와 한자음(춘수당). 한국 사람은 둘 다 씀
#  pip install pypinyin hanja
import re, unicodedata, warnings
warnings.filterwarnings("ignore")
import hanja
from pypinyin import lazy_pinyin
flat = lambda s: unicodedata.normalize("NFKC", s).lower().replace("臺", "台")
CHO, JUNG, END = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ", "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ", {"": 0, "n": 4, "ng": 21, "l": 8}
HEAD = dict(b="ㅂ", p="ㅍ", m="ㅁ", f="ㅍ", d="ㄷ", t="ㅌ", n="ㄴ", l="ㄹ", g="ㄱ", k="ㅋ", h="ㅎ", j="ㅈ", q="ㅊ", x="ㅅ", zh="ㅈ", ch="ㅊ", sh="ㅅ", r="ㄹ", z="ㅉ", c="ㅊ", s="ㅆ")
# 외래어 표기법 중국어 표: 첫 글자에 붙는 홀소리 + 뒤에 따로 오는 글자
TAIL = {"a": "ㅏ", "o": "ㅗ", "e": "ㅓ", "ai": "ㅏ 이", "ei": "ㅔ 이", "ao": "ㅏ 오", "ou": "ㅓ 우", "an": "ㅏn", "en": "ㅓn", "ang": "ㅏng", "eng": "ㅓng", "ong": "ㅜng", "i": "ㅣ", "ia": "ㅑ", "ie": "ㅖ", "iao": "ㅑ 오", "iu": "ㅠ", "ian": "ㅖn", "in": "ㅣn", "iang": "ㅑng", "ing": "ㅣng", "iong": "ㅠng", "u": "ㅜ", "ua": "ㅘ", "uo": "ㅝ", "uai": "ㅘ 이", "ui": "ㅜ 이", "uan": "ㅘn", "un": "ㅜn", "uang": "ㅘng", "ü": "ㅟ", "üe": "ㅞ", "üan": "ㅟ 안", "ün": "ㅟn"}
ALONE = {"yi": "이", "ya": "야", "ye": "예", "yao": "야오", "you": "유", "yan": "옌", "yin": "인", "yang": "양", "ying": "잉", "yong": "융", "yo": "요", "wu": "우", "wa": "와", "wo": "워", "wai": "와이", "wei": "웨이", "wan": "완", "wen": "원", "wang": "왕", "weng": "웡", "yu": "위", "yue": "웨", "yuan": "위안", "yun": "윈", "er": "얼", "zi": "쯔", "ci": "츠", "si": "쓰", "zhi": "즈", "chi": "츠", "shi": "스", "ri": "르"}
def syllable(p):
    if p in ALONE: return ALONE[p]
    m = re.match(r"(zh|ch|sh|[bpmfdtnlgkhjqxrzcs])?(.+)$", p); h, t = m[1] or "", m[2].replace("v", "ü")
    if h in "jqx" and h and t[0] == "u": t = "ü" + t[1:]
    if t not in TAIL: return p
    body, *rest = TAIL[t].split(" "); j = body[0]
    if h in ("j", "q", "zh", "ch", "z", "c"): j = {"ㅑ": "ㅏ", "ㅖ": "ㅔ", "ㅠ": "ㅜ"}.get(j, j) # 자, 제, 주
    cho = HEAD.get(h, "ㅇ")
    return chr(0xAC00 + (CHO.index(cho) * 21 + JUNG.index(j)) * 28 + END[body[1:]]) + "".join(rest)
# 음식과 흔한 말, 한국에서 굳은 이름
SAY = dict(x.split(" ") for x in """牛肉麵 우육면|牛肉面 우육면|小籠包 샤오롱바오|小籠湯包 샤오롱탕바오|湯包 탕바오|火鍋 훠궈|麻辣鍋 마라훠궈|涮涮鍋 샤브샤브|豆漿 또우장|咖啡館 카페|咖啡廳 카페|咖啡 카페|餐廳 식당|餐館 식당|小館 샤오관|食堂 식당|飯店 반점|酒樓 주루|夜市 야시장|市場 시장|早餐店 조식당|早餐 조식|蛋餅 단빙|蔥油餅 총유빙|蔥抓餅 총좌빙|魯肉飯 루러우판|滷肉飯 루러우판|雞肉飯 지러우판|火雞肉飯 훠지러우판|鴨肉 오리고기|鵝肉 거위고기|雞排 지파이|臭豆腐 취두부|珍珠奶茶 버블티|奶茶 밀크티|紅茶 홍차|茶飲 음료|麵線 곱창국수|拉麵 라멘|壽司 스시|日式 일식|居酒屋 이자카야|燒肉 야키니쿠|鐵板燒 철판구이|韓式 한식|烤肉 고기구이|牛排 스테이크|海鮮 해산물|餃子 교자|水餃 물만두|鍋貼 군만두|包子 바오쯔|饅頭 만터우|豆花 또우화|芋圓 위위안|刨冰 빙수|冰店 빙수가게|剉冰 빙수|冰品 빙수|鳳梨酥 펑리수|烘焙 베이커리|麵包 베이커리|甜點 디저트|蛋糕 케이크|披薩 피자|漢堡 버거|便當 도시락|素食 채식|素食館 채식당|食府 식부|鴨血 야쉐|燒餅 샤오빙|油條 유탸오|酒吧 바|茶館 찻집|粥 죽|門市 점|門市部 점|店 점|鼎泰豐 딘타이펑|50嵐 우스란|五十嵐 우스란|星巴克 스타벅스|麥當勞 맥도날드|肯德基 케이에프씨|摩斯漢堡 모스버거|路易莎 루이사|一蘭 이치란|海底撈 하이디라오|胡椒餅 후자오빙|度小月 두샤오위에|台北 타이베이|台中 타이중|台南 타이난|高雄 가오슝|花蓮 화롄|台東 타이둥|九份 지우펀|淡水 단수이|台灣 대만|士林 스린|西門 시먼|饒河 라오허|寧夏 닝샤|墾丁 컨딩|阿里山 아리산|宜蘭 이란|基隆 지룽|嘉義 자이|新竹 신주|桃園 타오위안""".split("|"))
SAID = re.compile("|".join(sorted(map(re.escape, SAY), key=len, reverse=True)))
HAN = "\u3400-\u9fff"
PLAIN = {"牛肉麵", "早餐店", "早餐", "滷肉飯", "魯肉飯", "雞肉飯", "臭豆腐", "雞排", "水餃", "小吃", "小吃店", "麵店", "便當", "自助餐", "咖啡", "咖啡廳", "餐廳", "火鍋", "冰店", "豆花", "restaurant", "cafe", "coffee", "bar", "滷味", "鹹酥雞", "鹽酥雞", "素食", "餐車", "炒飯", "豆漿店", "永和豆漿", "豆漿"}
def parts(name, one): # 아는 말은 그대로, 나머지는 one으로 읽음
    out, i = [], 0
    for m in SAID.finditer(name): out += [one(name[i:m.start()]), SAY[m[0]]]; i = m.end()
    return re.sub(r"\s+", " ", " ".join(out + [one(name[i:])])).strip().replace(" 점", "점").replace("점점", "점")
def read(name):
    s = flat(name)
    if not re.search(f"[{HAN}]", s) or re.search("[ぁ-ヿ]", s): return ""
    zh = "".join(re.findall(rf"[{HAN}\d]+", re.sub("[a-z][a-z0-9]*", "", s))) # 뒤에 붙은 영어 이름은 따로
    sound = parts(zh, lambda t: "".join(syllable(p) if re.fullmatch("[a-zü]+", p) else p for p in lazy_pinyin(t)))
    kor = parts(zh, lambda t: hanja.translate(t, "substitution")); eng = " ".join(re.findall(r"[a-z][a-z']+", s))
    if re.match(f"[a-z&' ]+[{HAN}]", s) and eng: sound, kor, eng = f"{eng} {sound}", "", "" # Notch咖啡
    says = [sound, kor, eng if len(eng) > 3 else ""]
    return ";".join(dict.fromkeys(x for x in says if x and not re.search(f"[{HAN}]", x)))
def clean(n):
    n = unicodedata.normalize("NFC", n).replace("|", " "); n = re.sub(r"[(\[【（「〔].*?[)\]】）」〕]", " ", n)
    n = re.split(r"\s[-–—:/]\s|[_｜，,、/]|\s?-(?=[" + HAN + "])", n)[0]; n = re.sub(r"[^\w\s'’&.+\-·]", " ", n); return re.sub(r"\s+", " ", n).strip(" -.&·")
for w, k in {"鼎泰豐": "딘타이펑", "永康牛肉麵": "융캉 우육면;영강 우육면", "春水堂": "춘수이탕;춘수당", "林東芳牛肉麵": "린둥팡 우육면;임동방 우육면", "鬍鬚張": "후쉬장;호수장", "八方雲集": "바팡윈지;팔방운집"}.items(): assert read(w) == k, (w, read(w))
