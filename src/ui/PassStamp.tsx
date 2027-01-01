// 여권 도장 하나: 나라 랜드마크 + 나라 이름 + 다녀온 곳 + 날짜. 틀 네 가지, 나라마다 잉크 색이 다름
import { landmark } from "./landmarks";
import { useShape } from "./RegionShape";

const INK = ["#1c4f86", "#a8323f", "#1b6b52", "#66459a", "#8a4f1d", "#0d6a7a", "#9c2f6b"];
const PAPER = "#fbf7ec";
const NAME: Record<string, string> = { HK: "HONG KONG", MO: "MACAO", GB: "UNITED KINGDOM", US: "U.S.A.", AE: "U.A.E." };
const en = typeof Intl.DisplayNames === "function" ? new Intl.DisplayNames(["en"], { type: "region" }) : null;
const english = (code: string) => { try { return NAME[code] ?? (en?.of(code) ?? code).toUpperCase(); } catch { return code; } };

function Art({ code, ink }: { code: string; ink: string }) {
  const art = landmark(code), shape = useShape(art ? null : code);
  if (!art) return shape ? <svg x="6" y="6" width="88" height="88" viewBox="-6 -6 312 312"><path d={shape} fill={ink} /></svg> : null;
  return art[1].flatMap(([k, d], i) => {
    const line = /[lc]/i.test(k), col = /[fl]/i.test(k) ? ink : PAPER;
    const p = line ? { fill: "none", stroke: col, strokeWidth: /l/i.test(k) ? 2.6 : 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const } : { fill: col };
    return [<path key={i} d={d} {...p} />, k < "a" && <path key={`${i}r`} d={d} transform="matrix(-1 0 0 1 100 0)" {...p} />];
  });
}

/** seed: 몇 번째 도장인지. 같은 도장은 늘 같은 모양과 기울기 */
export default function PassStamp({ code, name, city, date, seed }: { code: string; name: string; city: string; date: string; seed: number }) {
  const ink = INK[(code.charCodeAt(0) * 3 + code.charCodeAt(1)) % INK.length], kind = seed % 4, id = `ps${seed}`;
  const title = english(code), line = city && city !== name ? `${name} · ${city}` : name;
  const fit = (s: string, max: number, w: number, k: number) => Math.min(max, w / (s.length * k)); // 글자 수에 맞춘 크기
  const ring = { fill: "none", stroke: ink };
  const at = (x: number, y: number, s: number) => <g transform={`translate(${x} ${y}) scale(${s})`}><Art code={code} ink={ink} /></g>;
  const text = (s: string, y: number, size: number, fill = ink, gap = 0) => <text x="100" y={y} textAnchor="middle" fontSize={size} fontWeight={800} fill={fill} letterSpacing={gap}>{s}</text>;
  const arc = (s: string, path: string, size: number, gap: number) => <><path id={path + id} d={path === "u" ? "M24 100a76 76 0 0 1 152 0" : "M12.5 100a87.5 87.5 0 0 0 175 0"} fill="none" /><text fontSize={size} fontWeight={800} fill={ink} letterSpacing={gap}><textPath href={`#${path}${id}`} startOffset="50%" textAnchor="middle">{s}</textPath></text></>;
  return (
    <svg className="pass-stamp" viewBox="0 0 200 200" aria-hidden="true" style={{ transform: `rotate(${[-7, 5, -3, 8, 3, -6][seed % 6]}deg)`, maskPosition: `${(seed * 61) % 256}px ${(seed * 97) % 256}px`, WebkitMaskPosition: `${(seed * 61) % 256}px ${(seed * 97) % 256}px` }}>
      {kind === 0 && <>{/* 동그란 도장: 글자가 테두리를 따라 */}
        <circle cx="100" cy="100" r="96" {...ring} strokeWidth="4" /><circle cx="100" cy="100" r="69" {...ring} strokeWidth="1.6" />
        {arc(title, "u", fit(title, 17, 190, .74), 2)}{arc(line, "d", fit(line, 14, 190, .95), .5)}
        {at(49, 34, 1.02)}{text(date, 148, 14)}
        <path d="M15 96l4 4-4 4-4-4zM185 96l4 4-4 4-4-4z" fill={ink} />
      </>}
      {kind === 1 && <>{/* 네모 도장: 위에 잉크 띠 */}
        <rect x="10" y="6" width="180" height="188" rx="14" {...ring} strokeWidth="4" /><path d="M10 40V20a14 14 0 0 1 14-14h152a14 14 0 0 1 14 14v20z" fill={ink} />
        {text(title, 30, fit(title, 19, 160, .74), PAPER, 1.5)}{at(48, 43, 1.04)}
        <path d="M20 149h160" stroke={ink} strokeWidth="1.6" />{text(line, 167, fit(line, 16, 160, .95))}{text(date, 185, 14)}
      </>}
      {kind === 2 && <>{/* 여덟모 도장 */}
        <path d="M58 4h84l54 54v84l-54 54H58L4 142V58z" {...ring} strokeWidth="4" strokeLinejoin="round" /><path d="M61 12h78l49 49v78l-49 49H61l-49-49V61z" {...ring} strokeWidth="1.6" strokeLinejoin="round" />
        {text(title, 34, fit(title, 17, 98, .78), ink, 1)}{at(48, 35, 1.04)}
        {text(line, 155, fit(line, 16, 140, .95))}{text(date, 174, 14)}
      </>}
      {kind === 3 && <>{/* 우표처럼 테두리가 올록볼록한 도장 */}
        <rect x="8" y="8" width="184" height="184" rx="6" {...ring} strokeWidth="7" strokeDasharray="0 11.5" strokeLinecap="round" /><rect x="18" y="18" width="164" height="164" rx="4" {...ring} strokeWidth="2.4" />
        {text(title, 39, fit(title, 17, 148, .74), ink, 1.5)}{at(50, 40, 1)}
        <path d="M18 138h164v44H18z" fill={ink} />{text(line, 157, fit(line, 16, 148, .95), PAPER)}{text(date, 175, 14, PAPER)}
      </>}
    </svg>
  );
}
