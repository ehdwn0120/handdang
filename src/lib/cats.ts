/** 지도 위에 세울 수 있는 고양이 그림 (art/ 아래 이름) */
export const CATS: Record<string, string[]> = {
  냥이: ["nyang", "pose/hike", "pose/plane", "pose/photo", "pose/party", "pose/c-roll", "pose/c-sit", "pose/c-stretch", "pose/c-sleep", "pose/c-scarf", "pose/c-lei", "pose/c-night"],
  나비: ["nabi", "pose/n-walk", "pose/n-sit", "pose/n-jump", "pose/n-belly", "pose/n-pounce"],
  둘이: ["pose/pair", "pose/boxed", "pose/tumble", "pose/crash"],
};
/** 도장을 모으면 열리는 선물 고양이 [도장 개수, 그림, 이름]. 늘리려면 한 줄만 더하면 됨 */
export const GIFTS: [need: number, id: string, name: string][] = [
  [5, "pose/n-hat", "밀짚모자 나비"], [10, "pose/flag-star", "별 깃발 둘이"], [20, "pose/c-sun", "선글라스 냥이"], [30, "pose/n-scarf", "목도리 나비"], [40, "pose/c-crown", "황금 왕관 냥이"],
];
/** 팀 사진으로 고르는 그림. map은 대문에서 지도를 칠하는 둘 */
export const PICS = ["map", "pose/pair", "nyangf", "nabif", "pose/hike", "pose/plane", "pose/boxed"];
/** 이제 고를 수는 없지만 이미 고른 팀에는 그대로 보이는 그림 */
export const OLD_PICS = ["pose/party", "pose/photo"];
export const catSrc = (id: string) => `./art/${id}.webp`;
/** 고른 그림. 목록에서 없어진 그림이면 처음 냥이 */
export const catNow = (id: string) => (Object.values(CATS).flat().includes(id) || GIFTS.some((g) => g[1] === id) ? id : "nyang");
