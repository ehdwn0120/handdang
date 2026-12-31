// 사진 저장소(Cloudflare R2) 주소 발급 · 한도 · 지운 사진 정리 · 옛 사진 옮기기와 확인 · 밤마다 글 백업(backup.sql)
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

const BACKUP = "backup/"; // 하루 한 파일 backup/2026-12-31.json.gz. 팀 폴더(팀ID/)가 아니라서 앱에는 주소를 내주지 않음
const ROWS = ["trips", "places", "media", "marks"];

const del = async (key: string) => { const r = await r2.fetch(keyUrl(key), { method: "DELETE" }); return r.ok || r.status === 404; };

/** 버킷에 있는 모든 파일 이름과 크기. prefix 를 주면 그 폴더만 */
async function listAll(prefix = ""): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  for (let token = ""; ;) {
    const u = new URL(BASE);
    u.searchParams.set("list-type", "2");
    if (prefix) u.searchParams.set("prefix", prefix);
    if (token) u.searchParams.set("continuation-token", token);
    const r = await r2.fetch(u.toString());
    if (!r.ok) throw new Error(`R2 목록 ${r.status}`);
    const xml = await r.text();
    for (const m of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) out.set(m[1].match(/<Key>([^<]+)</)![1], Number(m[1].match(/<Size>(\d+)</)?.[1] ?? 0));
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

  // 밤마다 데이터베이스가 부름 (사람이 아님): 맞는 값을 들고 왔을 때만
  const pass = req.headers.get("x-backup");
  if (pass) {
    const { data: state } = await admin.from("backup_state").select("key").eq("id", 1).maybeSingle();
    if (!state || state.key !== pass) return json({ error: "백업 값이 맞지 않아요" }, 403);
    try {
      const done = await backup(admin);
      await admin.from("backup_state").update({ ok_at: new Date().toISOString(), error: null, ...done }).eq("id", 1);
      return json({ ok: true, ...done });
    } catch (e) {
      console.error("backup", e);
      await admin.from("backup_state").update({ error: String((e as Error).message ?? e).slice(0, 300) }).eq("id", 1);
      return json({ error: "백업하지 못했어요" }, 500);
    }
  }

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: { user } } = await admin.auth.getUser(token);
  if (!user) return json({ error: "로그인이 필요해요" }, 401);
  const { op, keys, family, day } = await req.json().catch(() => ({}));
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

  // 관리자만: 백업 목록, 그리고 고른 날의 사본에서 지금 보는 팀의 "없어진 글"만 되살림 (있는 글은 건드리지 않음)
  if (op === "backups" || op === "restore") {
    const { data: isAdmin } = await admin.from("app_admins").select("user_id").eq("user_id", user.id).maybeSingle();
    if (!isAdmin) return json({ error: "관리자만 할 수 있어요" }, 403);
    const days = [...await listAll(BACKUP)].map(([k, bytes]) => ({ day: dayOf(k), bytes })).sort((a, b) => b.day.localeCompare(a.day));
    if (op === "backups") return json({ days });
    if (!days.some((d) => d.day === day)) return json({ error: "그 날 백업이 없어요" }, 404);
    const r = await r2.fetch(keyUrl(`${BACKUP}${day}.json.gz`));
    if (!r.ok) return json({ error: "백업을 읽지 못했어요" }, 502);
    const old = await new Response(r.body!.pipeThrough(new DecompressionStream("gzip"))).json() as Dump;
    const { data: team } = await admin.from("members").select("user_id").eq("family_id", fam);
    const here = new Set(team?.map((m) => m.user_id));
    let restored = 0;
    for (const t of ROWS) {
      const rows = old[t].filter((x) => x.family_id === fam && !x.deleted_at).map(({ synced_at: _, ...x }) => ({ ...x, created_by: here.has(x.created_by as string) ? x.created_by : null }));
      for (let i = 0; i < rows.length; i += 500) {
        const { data, error } = await admin.from(t).upsert(rows.slice(i, i + 500), { onConflict: "id", ignoreDuplicates: true }).select("id");
        if (error) return json({ error: `${t}: ${error.message}` }, 500);
        if (t === "trips") restored += data!.length;
      }
    }
    return json({ restored });
  }

  return json({ error: "bad op" }, 400);
});

type Dump = Record<string, Record<string, unknown>[]>;
const dayOf = (key: string) => key.slice(BACKUP.length, BACKUP.length + 10);

/** 모든 글을 한 파일로. 다시 읽어 크기가 맞을 때만 성공이고, 성공한 뒤에만 30일 지난 사본을 지움 */
// shortcut: 한 번에 메모리로 읽음. 기록이 수만 개가 되면 팀별로 나눠야 함
async function backup(admin: ReturnType<typeof createClient>) {
  const out: Dump = { users: [] };
  for (let page = 1; ; page++) { // 데이터베이스를 통째로 잃었을 때 누구 것인지 알려면 이메일이 있어야 함
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    out.users.push(...data.users.map((u) => ({ id: u.id, email: u.email })));
    if (data.users.length < 1000) break;
  }
  for (const t of ["families", "members", ...ROWS]) {
    out[t] = [];
    for (let from = 0; ; from += 1000) {
      const q = admin.from(t).select("*").order(t === "members" ? "user_id" : "id");
      const { data, error } = await (t === "members" ? q.order("family_id") : q).range(from, from + 999);
      if (error) throw new Error(`${t}: ${error.message}`);
      out[t].push(...data);
      if (data.length < 1000) break;
    }
  }
  const file = await new Response(new Blob([JSON.stringify(out)]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
  const today = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10), key = `${BACKUP}${today}.json.gz`; // 한국 날짜
  const put = await r2.fetch(keyUrl(key), { method: "PUT", body: file, headers: { "content-type": "application/gzip" } });
  if (!put.ok) throw new Error(`R2 저장 ${put.status}`);
  const all = await listAll(BACKUP);
  if (all.get(key) !== file.byteLength) throw new Error("저장한 크기가 달라요");
  const last = new Date(Date.now() + 9 * 36e5 - KEEP_DAYS * 864e5).toISOString().slice(0, 10);
  for (const k of all.keys()) if (dayOf(k) < last) await del(k);
  return { bytes: file.byteLength, trips: out.trips.filter((x) => !x.deleted_at).length };
}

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
