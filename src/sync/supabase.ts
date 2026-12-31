import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { famNow } from "../data/scope";

// 공개용 값 (프로젝트 주소 + publishable/anon 키). 실제 보호는 Supabase RLS가 맡음.
const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const hasSupabase = !!(URL && KEY);

/** 기록 요청마다 지금 보는 팀을 알려 줌. 정말 그 팀 사람인지는 서버가 확인함 (supabase/rooms.sql) */
function withTeam(url: RequestInfo | URL, init?: RequestInit) {
  const f = famNow();
  if (!f || !String(url).includes("/rest/v1/")) return fetch(url, init);
  const headers = new Headers(init?.headers);
  if (!headers.has("x-family")) headers.set("x-family", f);
  return fetch(url, { ...init, headers });
}

export const supabase: SupabaseClient | null = hasSupabase
  ? createClient(URL!, KEY!, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: "handdang-auth" },
      global: { fetch: withTeam },
    })
  : null;
