// 사진 저장소(Cloudflare R2) 주소 발급 · 지우기 · 옛 사진 옮기기
// R2 키는 Supabase → Edge Functions → Secrets에만 있음 (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET)
// 버킷은 비공개. 앱은 여기서 10분짜리 주소를 받아 R2와 직접 주고받음. 경로는 "가족ID/…"인 것만 서명해 줌.
import { createClient } from "npm:@supabase/supabase-js@2";
import { AwsClient } from "npm:aws4fetch@1.0.20";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const env = (k: string) => Deno.env.get(k) ?? "";
const r2 = new AwsClient({ accessKeyId: env("R2_ACCESS_KEY_ID"), secretAccessKey: env("R2_SECRET_ACCESS_KEY"), service: "s3", region: "auto" });
const BASE = `https://${env("R2_ACCOUNT_ID")}.r2.cloudflarestorage.com/${env("R2_BUCKET")}/`;
const keyUrl = (key: string) => BASE + key.split("/").map(encodeURIComponent).join("/");
const thumbOf = (p: string) => p.replace(/(\.\w+)$/, "_t$1");

async function presign(method: "GET" | "PUT", key: string) {
  const u = new URL(keyUrl(key));
  u.searchParams.set("X-Amz-Expires", "600");
  const s = await r2.sign(new Request(u, { method }), { aws: { signQuery: true } });
  return s.url;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: { user } } = await admin.auth.getUser(token);
  if (!user) return json({ error: "로그인이 필요해요" }, 401);
  const { op, keys } = await req.json().catch(() => ({}));
  const { data: me } = await admin.from("members").select("family_id").eq("user_id", user.id).maybeSingle();
  const fam: string | undefined = me?.family_id;
  if (!fam) return json({ error: "가족이 없어요" }, 403);

  if (op === "put" || op === "get" || op === "delete") {
    const list: string[] = Array.isArray(keys) ? keys.slice(0, 200) : [];
    if (list.some((k) => typeof k !== "string" || !k.startsWith(fam + "/") || k.includes(".."))) return json({ error: "우리 가족 사진이 아니에요" }, 403);
    if (op === "delete") {
      for (const k of list) await r2.fetch(keyUrl(k), { method: "DELETE" });
      return json({ ok: true });
    }
    const urls: Record<string, string> = {};
    for (const k of list) urls[k] = await presign(op === "put" ? "PUT" : "GET", k);
    return json({ urls });
  }

  // 관리자만: Supabase Storage에 있는 옛 사진을 R2로 (한 번에 20장). 원본은 지우지 않음(되돌리기용).
  if (op === "migrate") {
    const { data: isAdmin } = await admin.from("app_admins").select("user_id").eq("user_id", user.id).maybeSingle();
    if (!isAdmin) return json({ error: "관리자만 할 수 있어요" }, 403);
    const pending = () => admin.from("media").select("id, family_id, storage_path", { count: "exact" })
      .eq("kind", "photo").is("deleted_at", null).not("family_id", "is", null)
      .or("storage_path.is.null,storage_path.not.like.r2:*");
    const { data: rows, error } = await pending().limit(20);
    if (error) return json({ error: error.message }, 500);
    let moved = 0;
    const failed: string[] = [];
    for (const m of rows ?? []) {
      const src = m.storage_path ?? `${m.id}.jpg`;
      const ext = src.match(/\.\w+$/)?.[0] ?? ".jpg";
      const dst = `${m.family_id}/${m.id}${ext}`;
      let ok = true;
      for (const [a, b] of [[src, dst], [thumbOf(src), thumbOf(dst)]]) {
        const { data: blob } = await admin.storage.from("photos").download(a);
        if (!blob) continue; // 서버에 없는 파일(아직 안 올라온 사진)은 건너뜀 → 그 폰이 나중에 R2로 올림
        const r = await r2.fetch(keyUrl(b), { method: "PUT", body: blob, headers: { "content-type": blob.type || "image/jpeg" } });
        if (!r.ok) ok = false;
      }
      if (!ok) { failed.push(m.id); continue; }
      const u = await admin.from("media").update({ storage_path: "r2:" + dst, updated_at: Date.now() }).eq("id", m.id);
      if (u.error) failed.push(m.id); else moved++;
    }
    const { count } = await pending().limit(1);
    return json({ moved, failed, left: count ?? 0 });
  }

  return json({ error: "bad op" }, 400);
});
