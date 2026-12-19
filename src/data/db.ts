// 1단계 로컬 저장소 (IndexedDB). 필드는 Supabase 스키마(docs/PLAN.md)와 같게 맞춰 둠.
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
  source: "kakao" | "google" | "osm";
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
  updatedAt: number;
  deletedAt: number | null;
};

class DB extends Dexie {
  trips!: Table<Trip, string>;
  places!: Table<Place, string>;
  media!: Table<Media, string>;
  constructor() {
    super("kimgane-map");
    this.version(1).stores({
      trips: "id, startDate, status, updatedAt",
      places: "id, tripId, regionCode, *regionPath",
      media: "id, tripId, placeId, kind, youtubeId",
    });
  }
}

export const db = new DB();
export const uid = () => crypto.randomUUID();
