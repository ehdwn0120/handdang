/** 지도 위에 세울 수 있는 고양이 그림 (art/ 아래 이름) */
export const CATS: Record<string, string[]> = {
  냥이: ["nyang", "pose/c-roll", "pose/c-sit", "pose/c-walk", "pose/c-stretch", "pose/c-sleep", "pose/jump", "pose/photo", "pose/run", "pose/party", "pose/snow", "pose/plane"],
  나비: ["nabi", "pose/n-walk", "pose/n-sit", "pose/n-jump", "pose/n-belly", "pose/n-pounce", "pose/crown", "pose/book", "pose/eat", "pose/boxed", "pose/swim", "pose/flip"],
};
export const catSrc = (id: string) => `./art/${id}.webp`;
/** 고른 그림의 이름. 없어진 그림이면 처음 냥이로 */
export const catOf = (id: string) => Object.keys(CATS).find((n) => CATS[n].includes(id));
