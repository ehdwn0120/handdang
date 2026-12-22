// 계정 지우기 · 가족 전체 지우기 (스토어 심사: 앱 안에서 탈퇴 가능해야 함)
// 서버 권한 키(SUPABASE_SERVICE_ROLE_KEY)는 Supabase가 함수에 자동으로 넣어 줌 — 코드·채팅에 없음
import { createClient } from "npm:@supabase/supabase-js@2";
import { AwsClient } from "npm:aws4fetch@1.0.20";

// R2(사진 저장소) — 키는 Secrets에만
const env = (k: string) => Deno.env.get(k) ?? "";
const r2 = new AwsClient({ accessKeyId: env("R2_ACCESS_KEY_ID"), secretAccessKey: env("R2_SECRET_ACCESS_KEY"), service: "s3", region: "auto" });
const r2Url = (key: string) => `https://${env("R2_ACCOUNT_ID")}.r2.cloudflarestorage.com/${env("R2_BUCKET")}/` + key.split("/").map(encodeURIComponent).join("/");

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: { user } } = await admin.auth.getUser(token);
  if (!user) return json({ error: "로그인이 필요해요" }, 401);
  const { action } = await req.json().catch(() => ({}));
  const { data: me } = await admin.from("members").select("family_id, role").eq("user_id", user.id).maybeSingle();

  if (action === "delete_family") {
    if (!me?.family_id || me.role !== "owner") return json({ error: "가족장만 가족 전체를 지울 수 있어요" }, 403);
    const e = await wipeFamily(admin, me.family_id);
    return e ? json({ error: e }, 500) : json({ ok: true });
  }

  if (action === "delete_me") {
    if (me?.family_id) {
      const { data: others } = await admin.from("members").select("user_id, role").eq("family_id", me.family_id).neq("user_id", user.id).order("created_at");
      if (!others?.length) {
        const e = await wipeFamily(admin, me.family_id); // 마지막 한 명이면 가족 기록·사진까지
        if (e) return json({ error: e }, 500);
      } else if (me.role === "owner" && !others.some((o) => o.role === "owner")) {
        await admin.from("members").update({ role: "owner" }).eq("user_id", others[0].user_id); // 가족장 넘기기
      }
    }
    const { error } = await admin.auth.admin.deleteUser(user.id); // members 행은 함께 지워짐
    return error ? json({ error: error.message }, 500) : json({ ok: true });
  }

  return json({ error: "bad action" }, 400);
});

/** 가족의 사진 파일을 지우고 가족을 지움 (기록·구성원·초대는 DB가 함께 지움). 실패하면 이유 */
async function wipeFamily(admin: ReturnType<typeof createClient>, fam: string): Promise<string | null> {
  const { data: media, error } = await admin.from("media").select("id, storage_path").eq("family_id", fam).eq("kind", "photo");
  if (error) return error.message;
  const names: string[] = [];
  const r2Keys: string[] = [];
  for (const m of (media ?? []) as { id: string; storage_path: string | null }[]) {
    const p = m.storage_path ?? `${m.id}.jpg`;
    const pair = (x: string) => [x, x.replace(/(\.\w+)$/, "_t$1")];
    if (p.startsWith("r2:")) r2Keys.push(...pair(p.slice(3)));
    else names.push(...pair(p));
    // 옮긴 사진은 Supabase에 원본이 남아 있을 수 있어서 같이 지움
    if (p.startsWith("r2:")) names.push(...pair(p.slice(3)), ...pair(`${m.id}.jpg`));
  }
  for (const k of r2Keys) {
    const r = await r2.fetch(r2Url(k), { method: "DELETE" });
    if (!r.ok && r.status !== 404) return `사진 지우기 실패(R2 ${r.status})`;
  }
  for (let i = 0; i < names.length; i += 100) {
    const r = await admin.storage.from("photos").remove(names.slice(i, i + 100));
    if (r.error) return `사진 지우기 실패: ${r.error.message}`;
  }
  const r = await admin.from("families").delete().eq("id", fam);
  return r.error?.message ?? null;
}
