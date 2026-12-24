/** 지도 위에 세울 수 있는 고양이 그림 (art/ 아래 이름) */
export const CATS: Record<string, string[]> = {
  냥이: ["nyang", "pose/c-roll", "pose/c-sit", "pose/c-walk", "pose/c-stretch", "pose/c-sleep", "pose/photo", "pose/snow"],
  나비: ["nabi", "pose/n-walk", "pose/n-sit", "pose/n-jump", "pose/n-belly", "pose/n-pounce", "pose/crown", "pose/swim"],
};
/** 팀 사진으로 고를 수 있는 그림 */
export const PICS = ["pose/pair", "nyangf", "nabif", "pose/party", "pose/photo", "pose/hike", "pose/swim", "pose/spa", "pose/plane", "pose/snow", "pose/eat", "pose/crown"];
export const catSrc = (id: string) => `./art/${id}.webp`;
/** 고른 그림. 목록에서 없어진 그림이면 처음 냥이 */
export const catNow = (id: string) => (Object.values(CATS).flat().includes(id) ? id : "nyang");
