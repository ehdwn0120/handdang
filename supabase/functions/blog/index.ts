// 카카오(다음) 블로그·이미지 검색 대신 불러 주기. 키는 Supabase 비밀값 KAKAO_REST_KEY (코드에 없음)
// 가족에 들어가 있는 사람만 부를 수 있음 (아래 isMember)
// { query } → 블로그 글 맨 위 3개 / { query, kind: "image" } → 이미지 맨 위 15개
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
  const { query, kind } = await req.json().catch(() => ({}));
  if (typeof query !== "string" || !query.trim() || query.length > 100) {
    return new Response('{"error":"bad query"}', { status: 400, headers: CORS });
  }
  const image = kind === "image";
  const q = new URLSearchParams({ query, size: image ? "15" : "3", sort: "accuracy" });
  const r = await fetch(`https://dapi.kakao.com/v2/search/${image ? "image" : "blog"}?${q}`, {
    headers: { Authorization: `KakaoAK ${Deno.env.get("KAKAO_REST_KEY") ?? ""}` },
  });
  return new Response(await r.text(), { status: r.status, headers: { ...CORS, "Content-Type": "application/json" } });
});
