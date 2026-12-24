// 가족끼리 남기는 발도장과 한 줄 댓글
import { useLiveQuery } from "dexie-react-hooks";
import { db, uid, type Mark } from "../data/db";
import { usePrefs } from "./store";

/** 이 폰에 로그인한 사람 (sync.ts 가 적어 둠) */
export const myId = () => localStorage.getItem("handdang-owner");
export const isMine = (m: Mark) => m.createdBy === myId();

async function add(kind: "paw" | "say", target: string, body = "") {
  const now = Date.now();
  await db.marks.put({ id: uid(), kind, target, body, data: null, author: usePrefs.getState().author, createdBy: myId(), createdAt: now, updatedAt: now, deletedAt: null });
}
export const say = (target: string, body: string) => add("say", target, body.trim().slice(0, 100));
export const unmark = (id: string) => db.marks.update(id, { deletedAt: Date.now(), updatedAt: Date.now() });

/** 한 사람이 하나씩 (폰 두 대에서 찍었어도 한 번으로 셈) */
export const pawsOf = (marks: Mark[]) => [...new Map(marks.filter((m) => m.kind === "paw").map((m) => [m.createdBy ?? m.author, m])).values()];
export async function togglePaw(target: string) {
  const mine = await db.marks.where("target").equals(target).filter((m) => m.kind === "paw" && !m.deletedAt && isMine(m)).toArray();
  if (mine.length) for (const m of mine) await unmark(m.id);
  else await add("paw", target);
}
/** 담은 곳들의 발도장 */
export const usePaws = () => useLiveQuery(() => db.marks.where("kind").equals("paw").filter((m) => !m.deletedAt).toArray(), []) ?? [];
