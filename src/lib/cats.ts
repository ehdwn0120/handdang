/** 지도 위에 세울 수 있는 고양이 그림 (art/ 아래 이름) */
export const CATS: Record<string, string[]> = {
  냥이: ["nyang", "pose/roll-c", "pose/hike", "pose/plane", "pose/photo", "pose/party", "pose/c-roll", "pose/c-sit", "pose/c-walk", "pose/c-stretch", "pose/c-sleep"],
  나비: ["nabi", "pose/n-walk", "pose/n-sit", "pose/n-jump", "pose/n-belly", "pose/n-pounce"],
  둘이: ["pose/pair", "pose/boxed", "pose/tumble", "pose/crash"],
};
/** 팀 사진으로 고르는 그림. map은 대문에서 지도를 칠하는 둘 */
export const PICS = ["map", "pose/pair", "nyangf", "nabif", "pose/hike", "pose/plane", "pose/boxed"];
/** 이제 고를 수는 없지만 이미 고른 팀에는 그대로 보이는 그림 */
export const OLD_PICS = ["pose/party", "pose/photo"];
export const catSrc = (id: string) => `./art/${id}.webp`;
/** 고른 그림. 목록에서 없어진 그림이면 처음 냥이 */
export const catNow = (id: string) => (Object.values(CATS).flat().includes(id) ? id : "nyang");
