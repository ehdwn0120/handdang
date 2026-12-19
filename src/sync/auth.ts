import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";

/** undefined = 아직 확인 중, null = 로그인 안 됨 */
export function useSession(): Session | null | undefined {
  const [s, setS] = useState<Session | null | undefined>(supabase ? undefined : null);
  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setS(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, session) => setS(session));
    return () => data.subscription.unsubscribe();
  }, []);
  return s;
}

/** 이메일로 6자리 코드 보내기. 새 계정은 만들지 않음 (두 사람 계정은 대시보드에서 미리 만들어 둠) */
export async function sendCode(email: string) {
  const { error } = await supabase!.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  if (error) throw new Error(authMessage(error.message, error.status));
}

export async function verifyCode(email: string, token: string) {
  const { error } = await supabase!.auth.verifyOtp({ email, token, type: "email" });
  if (error) throw new Error(authMessage(error.message, error.status));
}

export async function signOut() {
  await supabase!.auth.signOut();
}

function authMessage(msg: string, status?: number): string {
  const m = msg.toLowerCase();
  if (m.includes("signups not allowed") || m.includes("user not found") || m.includes("not allowed for otp"))
    return "등록된 이메일이 아니에요. 우리 두 사람 이메일만 들어올 수 있어요.";
  if (status === 429 || m.includes("rate limit") || m.includes("security purposes"))
    return "코드를 너무 자주 요청했어요. 잠시 뒤(1분쯤) 다시 해 주세요.";
  if (m.includes("expired") || m.includes("invalid")) return "코드가 맞지 않거나 시간이 지났어요. 새 코드를 받아 주세요.";
  if (m.includes("fetch") || m.includes("network")) return "인터넷에 연결되지 않았어요.";
  return msg;
}
