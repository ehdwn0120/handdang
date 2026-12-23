import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// 공개용 값 (프로젝트 주소 + publishable/anon 키). 실제 보호는 Supabase RLS가 맡음.
const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const hasSupabase = !!(URL && KEY);

export const supabase: SupabaseClient | null = hasSupabase
  ? createClient(URL!, KEY!, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: "handdang-auth" },
    })
  : null;
