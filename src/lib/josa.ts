const tail = (w: string) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return c >= 0 && c < 11172 ? c % 28 : 0; };
/** 을/를 */
export const objJosa = (w: string) => (tail(w) ? "을" : "를");
/** 으로/로 (ㄹ 받침은 '로') */
export const toJosa = (w: string) => (tail(w) && tail(w) !== 8 ? "으로" : "로");
/** 과/와 */
export const withJosa = (w: string) => (tail(w) ? "과" : "와");
/** 이/가 */
export const subJosa = (w: string) => (tail(w) ? "이" : "가");
/** 은/는 */
export const topJosa = (w: string) => (tail(w) ? "은" : "는");
