import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { TripInput } from "../data/repo";

type Prefs = {
  author: string; // 1단계: 이 기기를 쓰는 사람
  theme: "system" | "light" | "dark";
  color: "mint" | "pink" | "lavender" | "forest" | "cocoa"; // 색 테마 (이 폰에만)
  setColor: (c: Prefs["color"]) => void;
  setAuthor: (a: string) => void;
  setTheme: (t: Prefs["theme"]) => void;
  home: { lat: number; lng: number; addr?: string } | null; // 길 안내 출발지 '집'
  nav: "naver" | "kakao" | null; // 처음 한 번 고르고 기억
  title: string | null; // 골라 단 칭호 (이 폰에만)
  setTitle: (t: string) => void;
  cat: string; // 지도 위에 세운 고양이 그림 (이 폰에만)
  setCat: (c: string) => void;
  setHome: (h: Prefs["home"]) => void;
  hidden: string[]; // 글을 숨긴 팀원 (이 폰에만). 팀마다 따로라 이름 앞에 팀이 붙음 (lib/hide.ts)
  setNav: (n: Prefs["nav"]) => void;
};

export const usePrefs = create<Prefs>()(
  persist(
    (set) => ({
      author: "",
      theme: "system",
      color: "mint",
      setColor: (color) => set({ color }),
      setAuthor: (author) => set({ author }),
      setTheme: (theme) => set({ theme }),
      home: null,
      nav: null,
      title: null,
      setTitle: (title) => set({ title }),
      cat: "nyang",
      setCat: (cat) => set({ cat }),
      setHome: (home) => set({ home }),
      hidden: [],
      setNav: (nav) => set({ nav }),
    }),
    { name: "handdang-prefs" },
  ),
);

/** 작성 중인 기록 — 지도에서 여러 곳 선택하는 동안에도 유지 */
export type Draft = Omit<TripInput, "author">;
type DraftState = {
  draft: Draft | null;
  base: string; // 처음 연 모습 (바뀐 게 있는지 견주기)
  /** filled: 추천에서 담아 온 것처럼 이미 내용이 있는 초안 */
  setDraft: (d: Draft | null, filled?: boolean) => void;
  patch: (p: Partial<Draft>) => void;
  toggleRegion: (code: string) => void;
};

export const emptyDraft = (): Draft => ({
  title: "", startDate: today(), endDate: null, memo: "", tags: [], regionCodes: [], pois: [], youtube: [], blogs: [], photos: [],
});

/** 기록을 쓰다가 팀을 바꾸면 여기에 담아 새로 연 화면으로 넘김 */
export const DRAFT = "handdang-draft";
function carried(): Draft | null {
  const s = sessionStorage.getItem(DRAFT);
  sessionStorage.removeItem(DRAFT);
  try { return s ? JSON.parse(s) : null; } catch { return null; }
}

export const useDraft = create<DraftState>((set) => ({
  draft: carried(),
  base: "",
  setDraft: (draft, filled) => set({ draft, base: filled ? "" : JSON.stringify(draft) }),
  patch: (p) => set((s) => ({ draft: s.draft ? { ...s.draft, ...p } : s.draft })),
  toggleRegion: (code) =>
    set((s) => {
      if (!s.draft) return s;
      const has = s.draft.regionCodes.includes(code);
      return {
        draft: {
          ...s.draft,
          regionCodes: has ? s.draft.regionCodes.filter((c) => c !== code) : [...s.draft.regionCodes, code],
        },
      };
    }),
}));

/** 새로 칠해진 지역 → 도장 애니메이션 */
type StampState = { stamps: { id: number; codes: string[] }[]; push: (codes: string[]) => void; done: (id: number) => void };
export const useStamps = create<StampState>((set) => ({
  stamps: [],
  push: (codes) => set((s) => ({ stamps: [...s.stamps, { id: Date.now(), codes }] })),
  done: (id) => set((s) => ({ stamps: s.stamps.filter((x) => x.id !== id) })),
}));

/** 다가오는 주말 [토, 일] (오늘이 주말이면 이번 주말) */
export function nextWeekend(): [string, string] {
  const d = new Date();
  d.setDate(d.getDate() + (d.getDay() === 0 ? -1 : 6 - d.getDay()));
  const f = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
  const sat = f(d);
  d.setDate(d.getDate() + 1);
  return [sat, f(d)];
}

/** 어디 갈까에서 고른 날짜. 추천받기에서 고른 날이 동네 추천과 계획까지 이어짐 (처음 값만 다가오는 주말) */
export const useDates = create<{ dates: [string, string]; setDates: (dates: [string, string]) => void }>((set) => ({ dates: nextWeekend(), setDates: (dates) => set({ dates }) }));

export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function fmtDate(s: string | null) {
  return s ? s.replaceAll("-", ".") : "";
}
export function fmtRange(a: string | null, b: string | null) {
  if (!a) return "날짜 없음";
  if (!b || b === a) return fmtDate(a);
  return `${fmtDate(a)} – ${b.slice(0, 4) === a.slice(0, 4) ? fmtDate(b).slice(5) : fmtDate(b)}`;
}
