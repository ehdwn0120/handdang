// 1단계 로컬 저장소 (IndexedDB). 필드는 Supabase 스키마(docs/PLAN.md)와 같게 맞춰 둠.
import { SCOPE } from "./scope";
import Dexie, { type Table } from "dexie";

export type Trip = {
  id: string;
  title: string;
  startDate: string | null; // YYYY-MM-DD
  endDate: string | null;
  memo: string;
  tags: string[];
  albumUrl: string | null;
  status: "draft" | "confirmed";
  source: "manual" | "import";
  author: string; // 1단계: '나' | '아내' 등 표시 이름. 2단계에서 user id로 대체
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
};

export type Place = {
  id: string;
  tripId: string;
  regionCode: string; // 가장 깊은 코드
  regionPath: string[]; // 상위 코드 전체
  name: string;
  lat: number | null;
  lng: number | null;
  visitedOn: string | null;
  memo: string;
  // 가게·장소 검색으로 고른 경우 (지역만 고르면 null)
  poi?: Poi | null;
  updatedAt: number;
  deletedAt: number | null;
};

export type Poi = {
  source: "kakao" | "google" | "osm" | "city" | "tour" | "jp" | "mine"; // jp 해외(일본·베트남·대만·태국) 식당·명소 목록, mine 이름만 적은 곳
  id: string;
  address: string;
  category: string;
  phone: string;
  url: string; // 카카오맵 / OSM 등 원본 링크
};

export type Media = {
  id: string;
  tripId: string | null;
  placeId: string | null;
  kind: "youtube" | "blog" | "photo";
  url: string;
  youtubeId: string | null;
  startSeconds: number | null;
  title: string;
  description: string;
  thumbnailUrl: string | null;
  sort: number;
  // 사진 (kind === "photo")
  storagePath?: string | null; // Supabase Storage 'photos' 버킷 안 경로 (원본). 썸네일은 _t 붙임
  width?: number | null;
  height?: number | null;
  bytes?: number | null;
  takenAt?: number | null; // EXIF 촬영 시각 (ms)
  lat?: number | null;
  lng?: number | null;
  updatedAt: number;
  deletedAt: number | null;
};

/** 가족끼리 남기는 표시. paw: 발도장, say: 한 줄 댓글, wish: 함께 담은 곳 */
export type Mark = {
  id: string;
  kind: "paw" | "say" | "wish";
  target: string; // paw·say: 여행이나 담은 곳의 id, wish: 빈 글자
  body: string;
  data: unknown; // wish: 담은 곳 정보
  author: string;
  createdBy: string | null; // 서버가 정함
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
};

/** 사진 파일 자체. 썸네일은 계속 두고, 원본은 올린 뒤 지움 (용량 절약) */
export type PhotoBlob = {
  id: string; // media id
  thumb: Blob;
  full: Blob | null;
  uploaded: 0 | 1;
};

/** 동기화용 표시: 1 = 이 기기에서 바뀌고 아직 서버에 안 올라감 */
export type Syncable = { dirty?: 0 | 1 };

export class DB extends Dexie {
  trips!: Table<Trip & Syncable, string>;
  places!: Table<Place & Syncable, string>;
  media!: Table<Media & Syncable, string>;
  blobs!: Table<PhotoBlob, string>;
  marks!: Table<Mark & Syncable, string>;
  constructor(name: string) {
    super(name);
    this.version(1).stores({
      trips: "id, startDate, status, updatedAt",
      places: "id, tripId, regionCode, *regionPath",
      media: "id, tripId, placeId, kind, youtubeId",
    });
    // 2단계: 동기화 표시(dirty) + 사진 파일. 1단계에서 쓴 기록은 전부 '올릴 것'으로 표시
    this.version(2)
      .stores({
        trips: "id, startDate, status, updatedAt, dirty",
        places: "id, tripId, regionCode, *regionPath, dirty",
        media: "id, tripId, placeId, kind, youtubeId, dirty",
        blobs: "id, uploaded",
      })
      .upgrade(async (tx) => {
        for (const t of ["trips", "places", "media"]) await tx.table(t).toCollection().modify({ dirty: 1 });
      });
    this.version(3).stores({ marks: "id, kind, target, dirty" });
  }
}

export const db = new DB(SCOPE ? `handdang-${SCOPE}` : "handdang");
export const uid = () => crypto.randomUUID();

// ───────── 바뀐 행 표시 ─────────
// 이 기기에서 쓴 행은 dirty=1 → 동기화가 서버에 올림.
// 서버에서 받아 온 행은 remote 트랜잭션(withRemote)으로 써서 표시하지 않음.
const REMOTE = Symbol("remote");
let onLocalWrite: (() => void) | null = null;
export const setLocalWriteListener = (f: (() => void) | null) => { onLocalWrite = f; };

for (const table of [db.trips, db.places, db.media, db.marks] as Table<Syncable & { id: string }, string>[]) {
  table.hook("creating", (_key, obj, tx) => {
    if ((tx as any)[REMOTE]) return;
    obj.dirty = 1;
    tx.on("complete", () => onLocalWrite?.());
  });
  table.hook("updating", (_mods, _key, _obj, tx) => {
    if ((tx as any)[REMOTE]) return;
    tx.on("complete", () => onLocalWrite?.());
    return { dirty: 1 };
  });
}

/** 서버에서 받은 변경을 쓰는 트랜잭션 (dirty 표시 안 함) */
export function withRemote<T>(fn: () => Promise<T>): Promise<T> {
  return db.transaction("rw", db.trips, db.places, db.media, db.marks, (tx) => {
    (tx as any)[REMOTE] = true;
    return fn();
  });
}
