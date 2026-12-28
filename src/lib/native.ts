// 한땅한땅 앱(native/) 안에서 열렸을 때. 앱 안 화면에는 공유와 파일 저장이 없어서 앱의 Phone 이 대신함
type Cap = { isNativePlatform(): boolean; PluginHeaders?: { name: string; methods: { name: string }[] }[]; nativePromise(plugin: string, method: string, opts: object): Promise<{ saved?: boolean; token?: string; lat?: number; lng?: number } | undefined> };
const cap = (window as unknown as { Capacitor?: Cap }).Capacitor;
export const isApp = !!cap?.isNativePlatform();

const pack = async (f: Blob, name: string) => {
  const url = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => no(r.error); r.readAsDataURL(f); });
  return { name, type: f.type, data: url.slice(url.indexOf(",") + 1) };
};

if (isApp) {
  navigator.canShare = () => true;
  navigator.share = async (d) => {
    const f = d?.files?.[0];
    await cap!.nativePromise("Phone", "share", { text: [d?.text, d?.url].filter(Boolean).join("\n"), ...(f && await pack(f, f.name)) });
  };
}

/** 파일로 저장. 앱에서 바로 저장했으면 true (브라우저와 옛 안드로이드는 스스로 알려 줌) */
export async function saveFile(f: Blob, name: string): Promise<boolean> {
  if (isApp) return !!(await cap!.nativePromise("Phone", "save", await pack(f, name)))?.saved;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(f);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  return false;
}

/** 맨 위 시계와 배터리 글씨 색을 화면 밝기에 맞춤 */
export const barStyle = (dark: boolean) => { if (isApp) void cap!.nativePromise("SystemBars", "setStyle", { style: dark ? "DARK" : "LIGHT" }).catch(() => {}); };

/** 알림. 알림이 없던 첫 시험판(1.5의 6)에서는 숨김 */
const phoneCan = (m: string) => !!cap?.PluginHeaders?.find((x) => x.name === "Phone")?.methods.some((x) => x.name === m);
export const appPush = phoneCan("push");
/** 이 폰의 알림 번호표. ask 면 허락 창을 띄움. 허락이 없으면 undefined */
export const pushToken = async (ask: boolean) => (await cap!.nativePromise("Phone", "push", { ask }))?.token;
/** 번호표를 버리고, 버린 번호표를 돌려줌 */
export const pushDrop = async () => (await cap!.nativePromise("Phone", "pushOff", {}))?.token;

/** 폰이 이미 알고 있는 마지막 위치. 새로 재지 않아서 바로 옴 */
export const lastPlace = async () => {
  const p = phoneCan("place") ? await cap!.nativePromise("Phone", "place", {}).catch(() => undefined) : undefined;
  return p?.lat != null && p.lng != null ? { lat: p.lat, lng: p.lng } : null;
};
