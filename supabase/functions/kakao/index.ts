// 카카오 '연결 해제 웹훅': 누가 카카오에서 앱 연결을 끊으면 카카오가 여기로 알려 줌 (supabase/kakao.sql)
// 카카오는 로그인 표가 없으니 이 기능만 Verify JWT 를 끔. 대신 주소 끝의 비밀번호로 확인: …/functions/v1/kakao/<KAKAO_HOOK_KEY>
Deno.serve(async (req) => {
  const key = Deno.env.get("KAKAO_HOOK_KEY") ?? "";
  const url = new URL(req.url);
  if (key.length < 20 || url.pathname.split("/").pop() !== key) return new Response("no", { status: 401 });
  const q = req.method === "POST" ? new URLSearchParams(await req.text()) : url.searchParams;
  const id = q.get("user_id") ?? "";
  if (!/^\d{1,20}$/.test(id)) return new Response("bad user_id", { status: 400 });
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/kakao_unlinked`, {
    method: "POST",
    headers: { apikey: service, Authorization: `Bearer ${service}`, "Content-Type": "application/json" },
    body: JSON.stringify({ p_id: id }),
  });
  if (r.ok) return new Response("ok");
  console.error("kakao_unlinked", r.status, await r.text());
  return new Response("fail", { status: 500 });
});
