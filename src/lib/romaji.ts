// 한글로 쓴 해외(주로 일본) 이름 → 로마자 후보
//   하카타 → hakata, 삿포로 → sapporo, 후쿠오카 → fukuoka, 이치란 → ichiran, 도톤보리 → dotonbori/totonbori
// 국립국어원 일본어 표기법은 첫소리 ㄱ·ㄷ·ㅈ을 k/g, t/d, ch/j 둘 다에 쓰므로 두 가지 후보를 만든다.

const CHO = ["g", "kk", "n", "d", "tt", "r", "m", "b", "pp", "s", "ss", "", "j", "jj", "ch", "k", "t", "p", "h"];
const JUNG = ["a", "ae", "ya", "yae", "o", "e", "yo", "ye", "o", "wa", "wae", "oe", "yo", "u", "wo", "we", "wi", "yu", "u", "ui", "i"];
// 종성: ㅅ·ㅆ·ㄷ·ㅌ 등은 다음 자음을 겹치는 촉음(っ), ㄴ·ㅇ·ㅁ은 ん
const JONG: (string | null)[] = ["", "k", "k", "k", "n", "n", "n", "Q", "r", "r", "r", "r", "r", "r", "r", "r", "m", "p", "p", "Q", "Q", "n", "Q", "Q", "k", "Q", "p", "Q"];

type Syl = { c: number; v: number; f: number } | { raw: string };

function split(s: string): Syl[] {
  return [...s].map((ch) => {
    const code = ch.charCodeAt(0) - 0xac00;
    if (code < 0 || code > 11171) return { raw: ch };
    return { c: Math.floor(code / 588), v: Math.floor((code % 588) / 28), f: code % 28 };
  });
}

function syllable(c: number, v: number, initial: boolean, voicedFirst: boolean): string {
  let con = CHO[c];
  let vow = JUNG[v];
  const yGlide = vow.startsWith("y") && vow !== "ye";
  // 첫소리 예사소리는 일본어 청음(k,t,ch) 또는 탁음(g,d,j) 둘 다 가능
  if (initial) {
    if (con === "g") con = voicedFirst ? "g" : "k";
    else if (con === "d") con = voicedFirst ? "d" : "t";
    else if (con === "j") con = voicedFirst ? "j" : "ch";
    else if (con === "b") con = "b";
  } else if (con === "j" && ["a", "ae", "e", "o"].includes(vow)) con = "z"; // 미야자키 → miyazaki (주·지는 ju·ji 그대로)
  // 일본어 특유 음절
  if (con === "s" && vow === "i") return "shi";
  if (con === "s" && yGlide) return "sh" + vow.slice(1);
  if ((con === "ch" || con === "j" || con === "z") && yGlide) return (con === "z" ? "j" : con) + vow.slice(1);
  if ((con === "ss" || con === "ch") && v === 18) return "tsu"; // 쓰·츠
  if (con === "ss") con = "s";
  if (con === "h" && vow === "u") return "fu";
  if ((con === "t" || con === "d") && vow === "u" && v === 18) return con === "t" ? "tsu" : "zu";
  if ((con === "j" || con === "z") && vow === "u" && v === 18) return "zu"; // 즈
  if (con === "t" && vow === "i") return "chi"; // 치(티는 드묾)
  if (con === "j" && vow === "i") return "ji";
  if (con === "z" && vow === "i") return "ji";
  if (con === "kk") con = "k";
  if (con === "tt") con = "t";
  if (con === "pp") con = "p";
  if (con === "jj") con = "j";
  if (vow === "ui") vow = "i";
  return con + vow;
}

function romanize(word: string, voicedFirst: boolean): string {
  const syls = split(word);
  let out = "";
  let pendingQ = false;
  syls.forEach((s, i) => {
    if ("raw" in s) { out += s.raw; pendingQ = false; return; }
    let part = syllable(s.c, s.v, i === 0 || "raw" in syls[i - 1], voicedFirst);
    if (pendingQ && /^[bcdfghjkmpqrstvwz]/.test(part)) part = (part.startsWith("ch") ? "t" : part[0]) + part;
    out += part;
    const f = JONG[s.f];
    pendingQ = f === "Q";
    if (f && f !== "Q") out += f;
  });
  return out;
}

/** 한글이 들어 있으면 로마자 후보 1~2개 (첫소리 청음 / 탁음) */
export function romajiCandidates(q: string): string[] {
  if (!/[가-힣]/.test(q)) return [];
  const words = q.trim().split(/\s+/);
  const a = words.map((w) => romanize(w, false)).join(" ");
  const b = words.map((w) => romanize(w, true)).join(" ");
  return a === b ? [a] : [a, b];
}
