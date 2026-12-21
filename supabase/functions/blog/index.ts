// 카카오(다음) 블로그 검색 대신 불러 주기. 키는 Supabase 비밀값 KAKAO_REST_KEY (코드에 없음)
// 로그인한 사람만 부를 수 있음 (Supabase가 JWT 확인). 검색어 하나만 받고, 맨 위 3개만 돌려줌
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const { query } = await req.json().catch(() => ({}));
  if (typeof query !== "string" || !query.trim() || query.length > 100) {
    return new Response('{"error":"bad query"}', { status: 400, headers: CORS });
  }
  const q = new URLSearchParams({ query, size: "3", sort: "accuracy" });
  const r = await fetch(`https://dapi.kakao.com/v2/search/blog?${q}`, {
    headers: { Authorization: `KakaoAK ${Deno.env.get("KAKAO_REST_KEY") ?? ""}` },
  });
  return new Response(await r.text(), { status: r.status, headers: { ...CORS, "Content-Type": "application/json" } });
});
