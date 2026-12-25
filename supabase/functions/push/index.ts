// 팀원 알림: 새 여행 기록을 올리면 같은 팀 다른 사람 폰으로 보냄 (표는 supabase/push.sql)
// 알림 열쇠는 처음 불릴 때 스스로 만들어 push_keys 에 넣음 → 따로 넣을 비밀값 없음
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

type Device = { endpoint: string; p256dh: string; auth: string };
/** 여러 폰으로. 앱을 지워서 없어진 주소는 정리. 몇 대에 갔는지 */
async function send(devices: Device[], msg: { title: string; body: string; tag: string; url: string }) {
  const { server } = await keys();
  const ok = await Promise.all(devices.map(async (d) => {
    try {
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

async function run(me: string, q: Record<string, unknown>): Promise<Response> {
  if (q.op === "state") {
    const off = await must(db.from("push_off").select("family_id").eq("user_id", me));
    return json({ key: (await keys()).pub, off: off!.map((x) => x.family_id) });
  }

  if (q.op === "on") {
    const s = q.sub as { endpoint?: string; keys?: { p256dh?: string; auth?: string } } | undefined;
    if (!goodUrl(s?.endpoint) || !/^[\w-]{80,100}=*$/.test(s?.keys?.p256dh ?? "") || !/^[\w-]{20,30}=*$/.test(s?.keys?.auth ?? "")) return json({ error: "알림 주소가 이상해요" }, 400);
    const d = { endpoint: s!.endpoint!, p256dh: s!.keys!.p256dh!, auth: s!.keys!.auth! };
    await must(db.from("push_devices").upsert({ ...d, user_id: me, created_at: new Date().toISOString() }, { onConflict: "endpoint" }));
    const old = await must(db.from("push_devices").select("endpoint").eq("user_id", me).order("created_at", { ascending: false }).range(MAX_DEVICES, MAX_DEVICES + 50));
    if (old!.length) await must(db.from("push_devices").delete().in("endpoint", old!.map((x) => x.endpoint)));
    // 처음 켠 폰에는 잘 오는지 바로 보이게 한 번
    const sent = q.hello ? await send([d], { title: "한땅한땅", body: "알림을 켰어! 가족이 기록을 남기면 알려 줄게.", tag: "hello", url: "" }) : 0;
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
    const devices = to.length ? await must(db.from("push_devices").select("endpoint, p256dh, auth").in("user_id", to)) : [];
    if (!devices!.length) return json({ sent: 0 });
    await must(db.from("push_log").update({ sent: true }).eq("trip_id", trip.id));
    const fam = await must(db.from("families").select("name").eq("id", trip.family_id).maybeSingle());
    const name = String(fam?.name ?? "").trim(), place = String(q.place ?? "").replace(/\s+/g, " ").trim().slice(0, 30);
    return json({ sent: await send(devices!, {
      title: name ? (name.endsWith("팀") ? name : `${name} 팀`) : "한땅한땅",
      body: `${mine.display_name || "가족"} 님이 ${place ? `${place} ` : "새 "}여행을 남겼어요 🐾`,
      tag: trip.id, url: `?team=${trip.family_id}&open=${trip.id}`,
    }) });
  }
  return json({ error: "bad op" }, 400);
}

export async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const { data: { user } } = await db.auth.getUser((req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, ""));
    if (!user) return json({ error: "로그인이 필요해요" }, 401);
    return await run(user.id, await req.json().catch(() => ({})));
  } catch (e) {
    console.error(e);
    return json({ error: "알림을 처리하지 못했어요" }, 500);
  }
}
if (import.meta.main) Deno.serve(handle);
