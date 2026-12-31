// 팀원 알림: 이 폰에서 켜고 끄기, 새 기록 알리기, 알림을 눌러 들어온 기록 열기 (보내는 일은 서버 함수 push)
import { create } from "zustand";
import { db } from "../data/db";
import { TELL } from "../data/repo";
import { NOW, famNow, scoped, wanted } from "../data/scope";
import { cityOf, placePath } from "../geo/regions";
import { callName } from "../lib/course";
import { appPush, isApp, pushDrop, pushToken } from "../lib/native";
import { useDraft } from "../lib/store";
import { callFn } from "../lib/tour";

/** ready: 서버가 준비됨, on: 이 폰에서 켬, off: 알림을 끈 팀, memory: 작년 오늘 알림(서버가 아직 모르면 없음), asked: 첫 화면에서 이미 물어봄 */
type S = { ready: boolean; on: boolean; asked: boolean; off: string[]; memory?: boolean };
const KEY = "handdang-push"; // "on" 켬, "no" 끄거나 거절
const said = localStorage.getItem(KEY);
export const usePush = create<S>(() => ({ ready: false, on: said === "on" && canPush() && (isApp || Notification.permission === "granted"), asked: !!said, off: [] }));
let key = "";

/** 이 브라우저가 알림을 받을 수 있는지. 아이폰은 홈 화면에 추가한 앱에서만 됨 */
export function canPush() { return isApp ? appPush : "serviceWorker" in navigator && "PushManager" in window && "Notification" in window; }
const call = async (body: object) => JSON.parse(await callFn("push", body));
const remember = (v: "on" | "no") => { localStorage.setItem(KEY, v); usePush.setState({ asked: true, on: v === "on" }); };
const worker = () => Promise.race([navigator.serviceWorker.ready, new Promise<never>((_, no) => setTimeout(() => no(new Error("앱을 껐다 켠 뒤 다시 해 주세요.")), 8000))]);

async function register(hello: boolean) {
  const pm = (await worker()).pushManager;
  const make = () => pm.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  // 예전 열쇠로 만든 주소가 남아 있으면 지우고 다시
  const sub = await make().catch(async (e) => { const old = await pm.getSubscription(); if (!old) throw e; await old.unsubscribe(); return make(); });
  await call({ op: "on", sub, hello });
}

/** 폰 설정에서 막아 둠. 앱은 두 번 거절하면 허락 창이 안 떠서 늘 이 안내를 */
export const blocked = () => isApp || Notification.permission === "denied";

async function registerApp(ask: boolean) {
  const token = await pushToken(ask);
  if (token) await call({ op: "on", token, hello: ask });
  return !!token;
}

/** 앱을 열 때 한 번: 서버가 준비됐는지 보고, 켜 둔 폰이면 알림 주소가 바뀌었을 수 있어서 다시 알려 줌 */
export async function loadPush() {
  try {
    const s = await call({ op: "state" }) as { key?: string; app?: boolean; off?: string[]; memory?: boolean };
    if (!s.key || (isApp && !s.app)) return;
    key = s.key;
    usePush.setState({ ready: true, off: s.off ?? [], memory: s.memory });
    if (!usePush.getState().on) return;
    if (!isApp) await register(false);
    else if (!(await registerApp(false))) remember("no"); // 폰 설정에서 알림을 막음
  } catch { /* 서버 함수가 아직 없거나 인터넷이 없음 → 다음에 */ }
}

/** 켜기. 누른 자리에서 바로 불러야 폰이 허락 창을 띄움 */
export async function pushOn(): Promise<boolean> {
  if (isApp) { const ok = await registerApp(true); remember(ok ? "on" : "no"); return ok; }
  if (await Notification.requestPermission() !== "granted") { remember("no"); return false; }
  await register(true);
  remember("on");
  return true;
}
export const pushNo = () => remember("no");
export async function pushOff() {
  if (isApp) {
    const token = appPush && await pushDrop();
    if (token) await call({ op: "off", endpoint: `fcm:${token}` }).catch(() => {});
    return remember("no");
  }
  const sub = canPush() ? await navigator.serviceWorker.getRegistration().then((r) => r?.pushManager.getSubscription()) : null;
  if (sub) { await call({ op: "off", endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe(); } // 서버가 못 들어도 주소가 없어져서 더 안 옴
  remember("no");
}
/** 로그아웃: 이 폰으로는 더 보내지 않음. 다음 사람에게는 새로 물어봄 */
export async function pushForget() {
  await pushOff().catch(() => {});
  localStorage.removeItem(KEY);
  usePush.setState({ on: false, asked: false });
}
export async function pushTeam(family: string, on: boolean) {
  await call({ op: "team", family, off: !on });
  usePush.setState((s) => ({ off: on ? s.off.filter((x) => x !== family) : [...s.off, family] }));
}
/** 작년 오늘 알림: 이 사람의 모든 폰에 */
export async function pushMemory(on: boolean) {
  await call({ op: "memory", on });
  usePush.setState({ memory: on });
}

const DAY = 864e5;
/** 서버에 올라간 새 기록을 팀에 알림. 하루가 지나도록 못 알린 것은 그만둠 */
export async function tellTeam() {
  const k = scoped(TELL), list: [string, number][] = JSON.parse(localStorage.getItem(k) ?? "[]");
  for (const [id, at] of list) {
    const t = await db.trips.get(id);
    if (t?.dirty) continue; // 아직 안 올라감
    if (t && !t.deletedAt && Date.now() - at < DAY) {
      const ps = await db.places.where("tripId").equals(id).filter((p) => !p.deletedAt).toArray();
      const names = [...new Set(ps.map((p) => callName(landOf(p.regionCode))))];
      try { await call({ op: "trip", trip: id, place: names[0] && names[0] + (names.length > 1 ? ` 외 ${names.length - 1}곳` : "") }); } catch { continue; }
    }
    const now: [string, number][] = JSON.parse(localStorage.getItem(k) ?? "[]"); // 그사이 더 늘었을 수 있음
    localStorage.setItem(k, JSON.stringify(now.filter((x) => x[0] !== id)));
  }
}
/** 알림에 적을 지역: 우리나라는 시·군·구, 해외는 나라 */
const landOf = (code: string) => { const p = placePath(code); return code.startsWith("KR") ? cityOf(p.find((c) => /^KR-\d{5}$/.test(c)) ?? code) : p[0]; };

/** 알림을 눌러 들어온 기록. 아직 안 받은 기록이면 받을 때까지 기다렸다가 엶 */
export const useWanted = create<{ trip: string | null }>(() => ({ trip: wanted }));
export function listenOpen(sync: () => void) {
  const open = (m: { team?: string | null; trip?: string | null }) => {
    if (useDraft.getState().draft) return; // 쓰던 기록이 있으면 그대로 둠
    if (!m.trip) return m.team ? location.assign(`./?team=${m.team}`) : undefined; // 팀장 넘겨받음: 새로 열어 권한을 다시 받음
    if (m.team && m.team !== famNow() && localStorage.getItem(NOW) !== m.team) return location.assign(`./?team=${m.team}&open=${m.trip}`);
    useWanted.setState({ trip: m.trip });
    sync();
  };
  const f = (e: MessageEvent) => { if (e.data?.type === "open-trip") open(e.data); };
  if (isApp) (window as unknown as { openTrip: (q: string) => void }).openTrip = (q) => { const p = new URLSearchParams(q); open({ team: p.get("team"), trip: p.get("open") }); }; // 앱(MainActivity)이 부름
  navigator.serviceWorker?.addEventListener("message", f);
  return () => navigator.serviceWorker?.removeEventListener("message", f);
}
