// 한국관광공사 관광정보 — Supabase 서버 기능(tour)을 거쳐서 부름 (키는 서버에만)
import { supabase } from "../sync/supabase";

export type TourItem = {
  contentid: string; contenttypeid: string; title: string; addr1?: string; tel?: string;
  mapx: string; mapy: string; firstimage?: string; cat3?: string;
  eventstartdate?: string; eventenddate?: string;
};

export async function tour(op: string, params: Record<string, string>): Promise<TourItem[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.functions.invoke("tour", { body: { op, params } });
  if (error) throw error;
  const j = typeof data === "string" ? JSON.parse(data) : data;
  const it = j?.response?.body?.items?.item;
  // 결과가 없으면 "", 하나면 객체로 옴
  return !it ? [] : Array.isArray(it) ? it : [it];
}

/** 관광공사 사진은 http 주소로 올 때가 있어서 https로 */
export const httpsImg = (u?: string) => (u ? u.replace(/^http:/, "https:") : "");
