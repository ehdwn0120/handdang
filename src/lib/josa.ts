const tail = (w: string) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return c >= 0 && c < 11172 ? c % 28 : 0; };
/** 을/를 */
export const objJosa = (w: string) => (tail(w) ? "을" : "를");
/** 과/와 */
export const withJosa = (w: string) => (tail(w) ? "과" : "와");
/** 은/는 */
export const topJosa = (w: string) => (tail(w) ? "은" : "는");
