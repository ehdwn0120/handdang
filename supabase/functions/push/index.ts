// 팀원 알림: 새 여행 기록을 올리면 같은 팀 다른 사람 폰으로 보냄 (표는 supabase/push.sql). 날마다 '작년 오늘'도 (memory.sql)
// 브라우저용 열쇠는 처음 불릴 때 스스로 만들어 push_keys 에 넣음. 스토어 앱용은 비밀값 FCM_KEY (Firebase 서비스 계정 파일 내용 그대로)
import { createClient } from "npm:@supabase/supabase-js@2";
import * as webpush from "jsr:@negrel/webpush@0.5.0";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const APP = "https://ehdwn0120.github.io/handdang/";
/** 크롬·삼성, 파이어폭스, 아이폰, 윈도우의 알림 서버만. 아무 주소로나 보내게 하지 못하게 */
const HOSTS = /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9.-]+\.(push\.apple|notify\.windows)\.com)$/;
const goodUrl = (u: unknown) => { try { const x = new URL(String(u)); return x.protocol === "https:" && !x.port && String(u).length < 1000 && HOSTS.test(x.hostname); } catch { return false; } };
const QUIET_MS = 10 * 60_000; // 한 사람이 이 시간 안에 또 올린 기록은 알리지 않음
const MAX_DEVICES = 10;

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
/** 표를 못 읽으면 멈춤 */
async function must<T>(q: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data;
}

let ready: Promise<{ server: webpush.ApplicationServer; pub: string }> | null = null;
async function load() {
  const read = () => must(db.from("push_keys").select("keys").eq("id", 1).maybeSingle());
  let row = await read();
  if (!row) {
    const keys = await webpush.exportVapidKeys(await webpush.generateVapidKeys({ extractable: true }));
    await must(db.from("push_keys").upsert({ id: 1, keys }, { onConflict: "id", ignoreDuplicates: true }));
    row = (await read())!; // 동시에 만들었으면 먼저 들어간 것
  }
  const vapidKeys = await webpush.importVapidKeys(row.keys, { extractable: false });
  return { server: await webpush.ApplicationServer.new({ contactInformation: APP, vapidKeys }), pub: await webpush.exportApplicationServerKey(vapidKeys) };
}
const keys = () => (ready ??= load().catch((e) => { ready = null; throw e; }));

/** 스토어 앱: Firebase 로 보냄. 주소는 "fcm:" + 폰 번호표, 잠그는 열쇠 칸은 비워 둠 */
const FCM = "fcm:";
type Account = { project_id: string; client_email: string; private_key: string };
const account = (() => { try { return JSON.parse(Deno.env.get("FCM_KEY") ?? "null") as Account | null; } catch { console.error("FCM_KEY 가 JSON 이 아님"); return null; } })();
const b64 = (x: string | ArrayBuffer) => btoa(String.fromCharCode(...(typeof x === "string" ? new TextEncoder().encode(x) : new Uint8Array(x)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
let pass: { token: string; until: number } | null = null;
async function fcmPass(a: Account) {
  if (pass && pass.until > Date.now()) return pass.token;
  const now = Math.floor(Date.now() / 1000), aud = "https://oauth2.googleapis.com/token";
  const body = `${b64(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64(JSON.stringify({ iss: a.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud, iat: now, exp: now + 3600 }))}`;
  const der = Uint8Array.from(atob(a.private_key.replace(/-----[^-]+-----|\s/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(body));
  const r = await fetch(aud, { method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${body}.${b64(sig)}` }) });
  if (!r.ok) throw new Error(`fcm 로그인 ${r.status}`);
  const t = await r.json();
  pass = { token: t.access_token, until: Date.now() + (t.expires_in - 300) * 1000 };
  return pass.token;
}
async function sendApp(endpoint: string, msg: Record<string, string>) {
  if (!account) return false;
  const r = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
    method: "POST", headers: { Authorization: `Bearer ${await fcmPass(account)}`, "Content-Type": "application/json" },
    body: JSON.stringify({ message: { token: endpoint.slice(FCM.length), data: msg, android: { priority: "HIGH", ttl: "86400s" } } }),
  });
  if (r.ok) return true;
  const why = await r.text();
  if (why.includes("UNREGISTERED")) await db.from("push_devices").delete().eq("endpoint", endpoint);
  else console.error("fcm", r.status, why.slice(0, 300));
  return false;
}

type Device = { endpoint: string; p256dh: string; auth: string };
/** 여러 폰으로. 앱을 지워서 없어진 주소는 정리. 몇 대에 갔는지 */
async function send(devices: Device[], msg: { title: string; body: string; tag: string; url: string }) {
  const { server } = await keys();
  const ok = await Promise.all(devices.map(async (d) => {
    try {
      if (d.endpoint.startsWith(FCM)) return await sendApp(d.endpoint, msg);
      await server.subscribe({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } }).pushTextMessage(JSON.stringify(msg), { ttl: 86400 });
      return true;
    } catch (e) {
      if (e instanceof webpush.PushMessageError && [404, 410].includes(e.response.status)) await db.from("push_devices").delete().eq("endpoint", d.endpoint);
      else console.error("push", e instanceof webpush.PushMessageError ? e.response.status : e);
      return false;
    }
  }));
  return ok.filter(Boolean).length;
}

const teamName = (n: unknown) => { const name = String(n ?? "").trim(); return name ? (name.endsWith("팀") ? name : `${name} 팀`) : "한땅한땅"; };
/** 이 사람들의 폰. 스토어 앱으로 받는 사람은 크롬으로는 안 보냄. 예전 앱이 남은 폰에 두 번 울리지 않게 (그 사람의 컴퓨터 크롬에도 안 감) */
async function devicesOf(users: string[]) {
  const all = (users.length ? await must(db.from("push_devices").select("user_id, endpoint, p256dh, auth").in("user_id", users)) : []) ?? [];
  const inApp = new Set(all.filter((d) => d.endpoint.startsWith(FCM)).map((d) => d.user_id));
  return all.filter((d) => !(inApp.has(d.user_id) && d.endpoint.startsWith("https://fcm.googleapis.com/")));
}

async function run(me: string, q: Record<string, unknown>): Promise<Response> {
  if (q.op === "state") {
    const off = await must(db.from("push_off").select("family_id").eq("user_id", me));
    const mem = await db.from("push_memory").select("user_id").eq("user_id", me).maybeSingle(); // 표가 아직 없으면(memory.sql) memory 를 빼고 보냄 → 앱이 그 줄을 숨김
    return json({ key: (await keys()).pub, app: !!account, off: off!.map((x) => x.family_id), memory: mem.error ? undefined : !!mem.data });
  }

  if (q.op === "memory") {
    if (q.on) await must(db.from("push_memory").upsert({ user_id: me }, { onConflict: "user_id", ignoreDuplicates: true }));
    else await must(db.from("push_memory").delete().eq("user_id", me));
    return json({ ok: true });
  }

  if (q.op === "on") {
    const s = q.sub as { endpoint?: string; keys?: { p256dh?: string; auth?: string } } | undefined;
    const app = typeof q.token === "string" && /^[\w:-]{100,400}$/.test(q.token);
    if (!app && (!goodUrl(s?.endpoint) || !/^[\w-]{80,100}=*$/.test(s?.keys?.p256dh ?? "") || !/^[\w-]{20,30}=*$/.test(s?.keys?.auth ?? ""))) return json({ error: "알림 주소가 이상해요" }, 400);
    const d = app ? { endpoint: FCM + q.token, p256dh: "", auth: "" } : { endpoint: s!.endpoint!, p256dh: s!.keys!.p256dh!, auth: s!.keys!.auth! };
    await must(db.from("push_devices").upsert({ ...d, user_id: me, created_at: new Date().toISOString() }, { onConflict: "endpoint" }));
    const old = await must(db.from("push_devices").select("endpoint").eq("user_id", me).order("created_at", { ascending: false }).range(MAX_DEVICES, MAX_DEVICES + 50));
    if (old!.length) await must(db.from("push_devices").delete().in("endpoint", old!.map((x) => x.endpoint)));
    // 처음 켠 폰에는 잘 오는지 바로 보이게 한 번
    const sent = q.hello ? await send([d], { title: "한땅한땅", body: "알림을 켰어! 팀원이 기록을 남기면 알려 줄게.", tag: "hello", url: "" }) : 0;
    return json({ ok: true, sent });
  }

  if (q.op === "off") {
    await must(db.from("push_devices").delete().eq("endpoint", String(q.endpoint)).eq("user_id", me));
    return json({ ok: true });
  }

  if (q.op === "team") {
    const family_id = String(q.family);
    if (!(await must(db.from("members").select("user_id").eq("user_id", me).eq("family_id", family_id).maybeSingle()))) return json({ error: "우리 팀이 아니에요" }, 403);
    if (q.off) await must(db.from("push_off").upsert({ user_id: me, family_id }, { onConflict: "user_id,family_id", ignoreDuplicates: true }));
    else await must(db.from("push_off").delete().eq("user_id", me).eq("family_id", family_id));
    return json({ ok: true });
  }

  if (q.op === "trip") {
    const trip = await must(db.from("trips").select("id, family_id, status, deleted_at").eq("id", String(q.trip)).maybeSingle());
    if (!trip || trip.deleted_at || trip.status !== "confirmed") return json({ sent: 0 });
    const team = await must(db.from("members").select("user_id, display_name").eq("family_id", trip.family_id));
    const mine = team!.find((m) => m.user_id === me);
    if (!mine) return json({ error: "우리 팀이 아니에요" }, 403);
    // 먼저 적어 둠: 같은 기록이면 여기서 멈춤
    const fresh = await must(db.from("push_log").upsert({ trip_id: trip.id, family_id: trip.family_id, user_id: me }, { onConflict: "trip_id", ignoreDuplicates: true }).select("trip_id"));
    if (!fresh!.length) return json({ sent: 0 });
    const recent = await must(db.from("push_log").select("trip_id").eq("family_id", trip.family_id).eq("user_id", me).eq("sent", true).gt("at", new Date(Date.now() - QUIET_MS).toISOString()).limit(1));
    if (recent!.length) return json({ sent: 0 });
    const off = new Set((await must(db.from("push_off").select("user_id").eq("family_id", trip.family_id)))!.map((x) => x.user_id));
    const to = team!.map((m) => m.user_id).filter((u) => u !== me && !off.has(u));
    const devices = await devicesOf(to);
    if (!devices.length) return json({ sent: 0 });
    await must(db.from("push_log").update({ sent: true }).eq("trip_id", trip.id));
    const fam = await must(db.from("families").select("name").eq("id", trip.family_id).maybeSingle());
    const place = String(q.place ?? "").replace(/\s+/g, " ").trim().slice(0, 30);
    return json({ sent: await send(devices, {
      title: teamName(fam?.name),
      body: `${mine.display_name || "팀원"} 님이 ${place ? `${place} ` : "새 "}여행을 남겼어요 🐾`,
      tag: trip.id, url: `?team=${trip.family_id}&open=${trip.id}`,
    }) });
  }

  // 팀장을 넘긴 사람이 바로 부름. 표는 give_owner(owner.sql)가 넘길 때마다 하나 남김 → 지우면서 한 번만 보냄
  if (q.op === "boss") {
    const note = await must(db.from("push_log").delete().eq("trip_id", String(q.note)).eq("user_id", me).not("boss", "is", null).select("family_id, boss").maybeSingle());
    if (!note) return json({ sent: 0 });
    const { family_id, boss } = note;
    const team = await must(db.from("members").select("user_id, display_name, role").eq("family_id", family_id));
    if (!team!.some((m) => m.user_id === boss && m.role === "owner") || (await must(db.from("push_off").select("user_id").eq("family_id", family_id).eq("user_id", boss).maybeSingle()))) return json({ sent: 0 });
    const fam = await must(db.from("families").select("name").eq("id", family_id).maybeSingle());
    return json({ sent: await send(await devicesOf([boss]), {
      title: teamName(fam?.name), body: `${team!.find((m) => m.user_id === me)?.display_name || "팀원"} 님이 팀장을 넘겨줬어요. 이제 팀장이에요!`,
      tag: String(q.note), url: `?team=${family_id}`,
    }) });
  }
  return json({ error: "bad op" }, 400);
}

type Memory = { user_id: string; trip_id: string; family_id: string; years: number; photos: number; places: string[] };
/** 날마다 데이터베이스가 부름: 여러 해 전 오늘 떠난 여행 (고르는 일과 하루 한 번은 take_memories 가 맡음) */
async function memories() {
  let sent = 0;
  for (const m of (await must(db.rpc("take_memories")) as Memory[] | null) ?? []) {
    const where = m.places[0] ? `${m.places[0]}${m.places.length > 1 ? ` 외 ${m.places.length - 1}곳` : ""} ` : "";
    try {
      sent += await send(await devicesOf([m.user_id]), { title: `${m.years}년 전 오늘`, body: `${where}여행을 떠났어요. 사진 ${m.photos}장을 다시 볼까요?`, tag: "memory", url: `?team=${m.family_id}&open=${m.trip_id}` });
    } catch (e) { console.error("memory", e); } // 한 사람이 안 돼도 나머지는 보냄
  }
  return sent;
}

export async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const pass = req.headers.get("x-backup"); // 데이터베이스가 부를 때만 (backup.sql 의 값)
    if (pass) {
      const state = await must(db.from("backup_state").select("key").eq("id", 1).maybeSingle());
      return state?.key === pass ? json({ sent: await memories() }) : json({ error: "값이 맞지 않아요" }, 403);
    }
    const { data: { user } } = await db.auth.getUser((req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, ""));
    if (!user) return json({ error: "로그인이 필요해요" }, 401);
    return await run(user.id, await req.json().catch(() => ({})));
  } catch (e) {
    console.error(e);
    return json({ error: "알림을 처리하지 못했어요" }, 500);
  }
}
if (import.meta.main) Deno.serve(handle);
