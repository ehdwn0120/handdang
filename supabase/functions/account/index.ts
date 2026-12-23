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
  const { action, family } = await req.json().catch(() => ({}));
  const { data: mine, error: err } = await admin.from("members").select("family_id, role").eq("user_id", user.id).order("created_at").order("family_id");
  if (err) return json({ error: err.message }, 500);

  if (action === "delete_family") {
    // 앱이 알려 준 팀(정말 그 팀 가족장일 때만). 알려 주지 않으면 처음 들어간 팀
    const me = family ? mine.find((m) => m.family_id === family) : mine[0];
    if (!me?.family_id || me.role !== "owner") return json({ error: "가족장만 가족 전체를 지울 수 있어요" }, 403);
    const e = await wipeFamily(admin, me.family_id);
    return e ? json({ error: e }, 500) : json({ ok: true });
  }

  if (action === "delete_me") {
    for (const me of mine) { // 들어가 있는 모든 팀에서
      const { data: others, error: e1 } = await admin.from("members").select("user_id, role").eq("family_id", me.family_id).neq("user_id", user.id).order("created_at");
      if (e1) return json({ error: e1.message }, 500); // 남은 사람을 모르면 아무것도 지우지 않음
      if (!others.length) {
        const e = await wipeFamily(admin, me.family_id); // 마지막 한 명이면 가족 기록·사진까지
        if (e) return json({ error: e }, 500);
      } else if (me.role === "owner" && !others.some((o) => o.role === "owner")) {
        const { error: e2 } = await admin.from("members").update({ role: "owner" }).eq("user_id", others[0].user_id).eq("family_id", me.family_id); // 가족장 넘기기
        if (e2) return json({ error: e2.message }, 500);
      }
    }
    const { error } = await admin.auth.admin.deleteUser(user.id); // members 행은 함께 지워짐
    return error ? json({ error: error.message }, 500) : json({ ok: true });
  }

  return json({ error: "bad action" }, 400);
});

/** 가족의 사진 파일을 지우고 가족을 지움 (기록·구성원·초대는 DB가 함께 지움). 실패하면 이유 */
async function wipeFamily(admin: ReturnType<typeof createClient>, fam: string): Promise<string | null> {
  // R2: 가족 폴더를 통째로 (기록에 적힌 경로를 믿지 않음 → 다른 가족 파일을 건드릴 수 없음)
  for (;;) {
    const u = new URL(r2Url(""));
    u.searchParams.set("list-type", "2");
    u.searchParams.set("prefix", fam + "/");
    const r = await r2.fetch(u.toString());
    if (!r.ok) return `사진 목록 받기 실패(R2 ${r.status})`;
    const keys = [...(await r.text()).matchAll(/<Key>([^<]+)<\/Key>/g)].map((m) => m[1]);
    if (!keys.length) break;
    for (let i = 0; i < keys.length; i += 25) {
      const rs = await Promise.all(keys.slice(i, i + 25).map((k) => r2.fetch(r2Url(k), { method: "DELETE" })));
      const bad = rs.find((x) => !x.ok && x.status !== 404);
      if (bad) return `사진 지우기 실패(R2 ${bad.status})`;
    }
  }
  // 옛 저장소(Supabase): 가족 폴더 + 아주 옛날 "사진ID.jpg"
  const box = admin.storage.from("photos");
  for (;;) {
    const { data, error } = await box.list(fam, { limit: 100 });
    if (error) return `사진 목록 받기 실패: ${error.message}`;
    if (!data?.length) break;
    const r = await box.remove(data.map((f) => `${fam}/${f.name}`));
    if (r.error || !r.data?.length) return `사진 지우기 실패: ${r.error?.message ?? ""}`;
  }
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin.from("media").select("id").eq("family_id", fam).eq("kind", "photo").order("id").range(from, from + 999);
    if (error) return error.message;
    const names = (data ?? []).flatMap((m) => [`${m.id}.jpg`, `${m.id}_t.jpg`]);
    for (let i = 0; i < names.length; i += 100) {
      const r = await box.remove(names.slice(i, i + 100));
      if (r.error) return `사진 지우기 실패: ${r.error.message}`;
    }
    if ((data?.length ?? 0) < 1000) break;
  }
  const r = await admin.from("families").delete().eq("id", fam);
  return r.error?.message ?? null;
}
