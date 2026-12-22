// 한국관광공사 관광정보(TourAPI) 대신 불러 주기. 키는 Supabase 비밀값 TOUR_API_KEY (코드에 없음)
// 가족에 들어가 있는 사람만 부를 수 있음 (아래 isMember)
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

/** 가족에 들어가 있는 로그인한 사람만 (공개 키만으로는 못 부름) */
async function isMember(req: Request): Promise<boolean> {
  const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/my_family`, {
    method: "POST",
    headers: { apikey: req.headers.get("apikey") ?? "", Authorization: req.headers.get("Authorization") ?? "", "Content-Type": "application/json" },
    body: "{}",
  }).catch(() => null);
  return !!r?.ok && typeof (await r.json().catch(() => null)) === "string";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (!(await isMember(req))) return new Response('{"error":"로그인이 필요해요"}', { status: 401, headers: { ...CORS, "Content-Type": "application/json" } });
  const { op, params } = await req.json().catch(() => ({}));
  // 경로 조작 막기: 기능 이름은 영문+숫자만
  if (typeof op !== "string" || !/^[a-zA-Z]+\d?$/.test(op)) return new Response('{"error":"bad op"}', { status: 400, headers: CORS });
  // 포털 키에 %가 들어 있으면(인코딩 키) URLSearchParams가 한 번 더 인코딩해 망가지므로 원래 글자로 되돌림
  const raw = (Deno.env.get("TOUR_API_KEY") ?? "").trim();
  const key = raw.includes("%") ? decodeURIComponent(raw) : raw;
  const q = new URLSearchParams({
    ...(params ?? {}),
    serviceKey: key,
    MobileOS: "ETC",
    MobileApp: "kimgane",
    _type: "json",
  });
  const r = await fetch(`https://apis.data.go.kr/B551011/KorService2/${op}?${q}`);
  return new Response(await r.text(), { status: r.status, headers: { ...CORS, "Content-Type": "application/json" } });
});
