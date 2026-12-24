// 카카오 로그인: 카카오 화면에 다녀오면 주소 끝(#access_token=…)에 로그인 표가 붙어 옴.
// 이 폰에서 누르고 나간 것만 받아들임 (남이 만든 링크로 남의 계정에 들어가게 하는 것을 막음)
import { toast } from "../lib/Dialog";
import { supabase } from "./supabase";

/** 카카오와 Supabase 설정이 끝난 뒤에 켬 (.env.production) */
export const KAKAO_LOGIN = import.meta.env.VITE_KAKAO_LOGIN === "on";
const GONE = "handdang-kakao"; // { link, at }: 로그인하러 갔는지, 지금 계정에 연결하러 갔는지
const NOT_YET = "아직 연결되지 않은 카카오 계정이에요. 이메일로 쓰고 있었다면 이메일로 들어온 뒤 설정에서 카카오를 연결해 주세요. 처음이면 가족에게 받은 초대 링크로 열어 주세요.";

type Back = { link: boolean; access: string; refresh: string; error: string };
/** 앱이 그려지기 전에 표를 꺼내고 주소에서 지움 */
function takeBack(): Back | null {
  const h = new URLSearchParams(location.hash.slice(1)), u = new URL(location.href);
  const access = h.get("access_token") ?? "", error = h.get("error_code") ?? h.get("error") ?? u.searchParams.get("error_code") ?? u.searchParams.get("error") ?? "";
  if (!access && !error) return null;
  let gone: { link: boolean; at: number } | null = null;
  try { gone = JSON.parse(localStorage.getItem(GONE) ?? "null"); } catch { /* 깨진 값은 없는 것으로 */ }
  localStorage.removeItem(GONE);
  for (const k of ["error", "error_code", "error_description"]) u.searchParams.delete(k);
  history.replaceState(null, "", u.pathname + u.search + (gone?.link ? "#/?tab=settings&pop=set-account" : "#/r/KR"));
  if (!gone || Date.now() - gone.at > 15 * 60_000) return null;
  return { link: gone.link, access, refresh: h.get("refresh_token") ?? "", error };
}
let came = KAKAO_LOGIN ? takeBack() : null;
let said = "";
/** 카카오에서 돌아왔는데 못 들어간 이유 */
export const kakaoError = () => said;

/** 카카오에 다녀왔으면 로그인을 마무리 */
let done: Promise<void> | undefined;
export const finishKakao = () => (done ??= finish().catch(() => tell("카카오 로그인을 마치지 못했어요. 인터넷을 확인하고 다시 해 주세요.")));
let link = false;
function tell(msg: string) {
  if (link) return toast(msg);
  said = msg;
  history.replaceState(null, "", "#/r/KR?pop=login");
}
async function finish() {
  const b = came;
  came = null;
  if (!b || !supabase) return;
  link = b.link;
  if (b.error) return tell(/already_exists/.test(b.error) ? "이 카카오 계정은 이미 다른 사람에게 연결돼 있어요." : /denied/.test(b.error) ? "카카오 로그인을 그만뒀어요." : "카카오 로그인을 마치지 못했어요. 이메일로 해 주세요.");
  const { data: { user }, error } = await supabase.auth.getUser(b.access);
  if (error || !user) throw error ?? new Error("no user");
  const { data: { session } } = await supabase.auth.getSession();
  if (link && session?.user.id !== user.id) return tell("카카오를 연결하지 못했어요. 다시 해 주세요.");
  if (!link && !localStorage.getItem("handdang-invite")) {
    // 초대도 팀도 없으면 들이지 않음. 방금 생긴 빈 계정은 지움 (남겨 두면 그 카카오를 원래 계정에 연결할 수 없음)
    const teams = await call(b.access, "rest/v1/rpc/my_teams", { p_since: {} });
    if (!Array.isArray(teams)) throw new Error("teams");
    if (!teams.length) {
      const fresh = Date.now() - Date.parse(user.created_at) < 15 * 60_000 && user.identities?.every((i) => i.provider === "kakao");
      if (fresh) await call(b.access, "functions/v1/account", { action: "delete_me" }).catch(() => {});
      return tell(NOT_YET);
    }
  }
  const set = await supabase.auth.setSession({ access_token: b.access, refresh_token: b.refresh });
  if (set.error) throw set.error;
  if (link) toast("카카오를 연결했어요");
}
async function call(token: string, path: string, body: object) {
  const r = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/${path}`, {
    method: "POST", body: JSON.stringify(body), signal: AbortSignal.timeout(15_000),
    headers: { "Content-Type": "application/json", apikey: import.meta.env.VITE_SUPABASE_ANON_KEY as string, Authorization: `Bearer ${token}` },
  });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

/** 카카오 화면으로. link: 지금 로그인한 계정에 카카오를 더함 */
export async function goKakao(link = false) {
  localStorage.setItem(GONE, JSON.stringify({ link, at: Date.now() }));
  const to = { provider: "kakao" as const, options: { redirectTo: location.origin + location.pathname } };
  const { error } = link ? await supabase!.auth.linkIdentity(to) : await supabase!.auth.signInWithOAuth(to);
  if (error) { localStorage.removeItem(GONE); throw new Error("카카오를 열지 못했어요. 잠시 뒤에 다시 해 주세요."); }
}
