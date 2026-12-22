// 한국관광공사 관광정보(TourAPI) 대신 불러 주기. 키는 Supabase 비밀값 TOUR_API_KEY (코드에 없음)
// 로그인한 사람만 부를 수 있음 (Supabase가 JWT 확인)
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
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
