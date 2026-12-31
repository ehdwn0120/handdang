// 사진 저장소(Cloudflare R2) 주소 발급 · 한도 · 지운 사진 정리 · 옛 사진 옮기기와 확인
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
const GB = 1024 ** 3;
const TOTAL_MAX = 9 * GB; // R2 무료는 10GB. 넘으면 요금이 나오므로 9GB에서 멈춤
const KEEP_DAYS = 30; // 지운 사진 파일을 이만큼 뒀다가 실제로 삭제
const FILE = /^[0-9a-f-]{36}(_t)?\.(webp|jpg)$/;
const thumbOf = (p: string) => p.replace(/(\.\w+)$/, "_t$1");

const del = async (key: string) => { const r = await r2.fetch(keyUrl(key), { method: "DELETE" }); return r.ok || r.status === 404; };

/** 버킷에 있는 모든 파일 이름 */
async function listAll(): Promise<Set<string>> {
  const out = new Set<string>();
  for (let token = ""; ;) {
    const u = new URL(BASE);
    u.searchParams.set("list-type", "2");
    if (token) u.searchParams.set("continuation-token", token);
    const r = await r2.fetch(u.toString());
    if (!r.ok) throw new Error(`R2 목록 ${r.status}`);
    const xml = await r.text();
    for (const m of xml.matchAll(/<Key>([^<]+)<\/Key>/g)) out.add(m[1]);
    token = xml.match(/<NextContinuationToken>([^<]+)</)?.[1] ?? "";
    if (!token) return out;
  }
}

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
  const { op, keys, family } = await req.json().catch(() => ({}));
  // 앱이 알려 준 팀(정말 그 팀 사람일 때만). 알려 주지 않으면 처음 들어간 팀
  const { data: mine } = await admin.from("members").select("family_id").eq("user_id", user.id).order("created_at").order("family_id");
  const fam: string | undefined = (family ? mine?.find((m) => m.family_id === family) : mine?.[0])?.family_id;
  if (!fam) return json({ error: "가족이 없어요" }, 403);

  if (op === "put" || op === "get") {
    const list: string[] = Array.isArray(keys) ? keys.slice(0, 200) : [];
    if (list.some((k) => typeof k !== "string" || !k.startsWith(fam + "/") || !FILE.test(k.slice(fam.length + 1)))) return json({ error: "우리 가족 사진이 아니에요" }, 403);
    if (op === "put") {
      const { data: b } = await admin.rpc("photo_bytes", { p_fam: fam });
      const max = b?.max ?? GB; // 팀마다 다른 한도 (families.photo_max, open.sql)
      if (b?.mine >= max) return json({ error: `우리 팀 사진 용량 ${max >= GB ? "1GB" : "500MB"}를 다 썼어요. 안 보는 사진을 지우면 다시 올라가요.` }, 413);
      if (b?.all >= TOTAL_MAX) return json({ error: "앱 전체 사진 공간이 꽉 찼어요. 앱 주인에게 알려 주세요." }, 413);
    }
    const urls: Record<string, string> = {};
    for (const k of list) urls[k] = await presign(op === "put" ? "PUT" : "GET", k);
    return json({ urls });
  }

  // 우리 가족이 지운 지 30일 넘은 사진 파일을 실제로 삭제 (앱이 하루에 한 번 부름)
  if (op === "purge") {
    const { data: rows, error } = await admin.from("media").select("id, storage_path").eq("family_id", fam).eq("kind", "photo")
      .lt("deleted_at", Date.now() - KEEP_DAYS * 864e5).like("storage_path", "r2:*").limit(50);
    if (error) return json({ error: error.message }, 500);
    let purged = 0;
    for (const m of rows ?? []) {
      const key = m.storage_path.slice(3);
      // 경로는 앱이 적은 값이라 그대로 믿지 않음: 우리 가족 폴더의 이 사진 파일일 때만
      if (key.startsWith(`${fam}/${m.id}.`) && !(await del(key) && await del(thumbOf(key)))) continue;
      const u = await admin.from("media").update({ storage_path: null }).eq("id", m.id);
      if (!u.error) purged++;
    }
    return json({ purged });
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
      const ext = m.storage_path?.match(/\.(webp|jpg)$/)?.[0] ?? ".jpg";
      const dst = `${m.family_id}/${m.id}${ext}`;
      if (!(await copyOld(admin, m.id, dst))) { failed.push(m.id); continue; } // 원본이 없으면 옮김으로 표시하지 않음
      const u = await admin.from("media").update({ storage_path: "r2:" + dst, updated_at: Date.now() }).eq("id", m.id);
      if (u.error) failed.push(m.id); else moved++;
    }
    const { count } = await pending().limit(1);
    return json({ moved, failed, left: count ?? 0 });
  }

  // 관리자만: 기록에 있는 사진이 R2에 진짜 다 있는지 확인. 빠진 건 옛 저장소에서 다시 가져옴
  if (op === "verify") {
    const { data: isAdmin } = await admin.from("app_admins").select("user_id").eq("user_id", user.id).maybeSingle();
    if (!isAdmin) return json({ error: "관리자만 할 수 있어요" }, 403);
    const have = await listAll();
    let checked = 0, repaired = 0, tries = 0; // 한 번에 20장까지만 다시 가져옴
    const missing: string[] = [];
    for (let from = 0; ; from += 1000) {
      const { data: rows, error } = await admin.from("media").select("id, family_id, storage_path").eq("kind", "photo")
        .is("deleted_at", null).like("storage_path", "r2:*").order("id").range(from, from + 999);
      if (error) return json({ error: error.message }, 500);
      for (const m of rows ?? []) {
        checked++;
        const key = m.storage_path.slice(3);
        if (have.has(key) && have.has(thumbOf(key))) continue;
        if (tries < 20 && key.startsWith(`${m.family_id}/${m.id}.`) && ++tries && await copyOld(admin, m.id, key)) repaired++;
        else missing.push(m.id);
      }
      if ((rows?.length ?? 0) < 1000) break;
    }
    return json({ checked, repaired, missing: missing.length });
  }

  return json({ error: "bad op" }, 400);
});

/** 옛 저장소(Supabase)의 사진과 썸네일을 R2로 복사. 둘 다 옮겨졌을 때만 true */
async function copyOld(admin: ReturnType<typeof createClient>, id: string, dst: string): Promise<boolean> {
  const ext = dst.slice(dst.lastIndexOf("."));
  for (const src of [dst, `${id}${ext}`]) { // "가족ID/사진ID.webp" 또는 아주 옛날 "사진ID.jpg"
    const full = (await admin.storage.from("photos").download(src)).data;
    const thumb = (await admin.storage.from("photos").download(thumbOf(src))).data;
    if (!full || !thumb) continue;
    for (const [k, blob] of [[dst, full], [thumbOf(dst), thumb]] as const) {
      const r = await r2.fetch(keyUrl(k), { method: "PUT", body: blob, headers: { "content-type": blob.type || "image/jpeg" } });
      if (!r.ok) return false;
    }
    return true;
  }
  return false;
}
