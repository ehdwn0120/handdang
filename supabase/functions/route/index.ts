// 카카오모빌리티 자동차 길찾기 대신 불러 주기 (실제 도로 거리·시간). 키는 Supabase 비밀값 KAKAO_REST_KEY (코드에 없음)
// 가족에 들어가 있는 사람만 부를 수 있음 (아래 isMember)
// { points: [[경도, 위도], …] } 출발지부터 순서대로 2~12곳 → { legs: [{ m, s }] } 구간마다 거리(m)·시간(초)
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const reply = (status: number, b: object) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });

/** 가족에 들어가 있는 로그인한 사람만 (공개 키만으로는 못 부름) */
async function isMember(req: Request): Promise<boolean> {
  const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/my_family`, {
    method: "POST",
    headers: { apikey: req.headers.get("apikey") ?? "", Authorization: req.headers.get("Authorization") ?? "", "Content-Type": "application/json" },
    body: "{}",
  }).catch(() => null);
  return !!r?.ok && typeof (await r.json().catch(() => null)) === "string";
}

const inKorea = (p: unknown): p is [number, number] => Array.isArray(p) && p.length === 2 && p[0] > 124 && p[0] < 132 && p[1] > 32.8 && p[1] < 38.9;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (!(await isMember(req))) return reply(401, { error: "로그인이 필요해요" });
  const { points } = await req.json().catch(() => ({}));
  if (!Array.isArray(points) || points.length < 2 || points.length > 12 || !points.every(inKorea)) return reply(400, { error: "bad points" });

  const headers = { Authorization: `KakaoAK ${Deno.env.get("KAKAO_REST_KEY") ?? ""}`, "Content-Type": "application/json" };
  const via = points.slice(1, -1), xy = ([x, y]: [number, number]) => ({ x, y });
  // 들를 곳 5곳까지는 자동차 길찾기, 그보다 많으면 다중 경유지 길찾기
  const r = via.length <= 5
    ? await fetch(`https://apis-navi.kakaomobility.com/v1/directions?${new URLSearchParams({
      origin: points[0].join(","), destination: points.at(-1).join(","), summary: "true",
      ...(via.length ? { waypoints: via.map((p) => p.join(",")).join("|") } : {}),
    })}`, { headers })
    : await fetch("https://apis-navi.kakaomobility.com/v1/waypoints/directions", {
      method: "POST", headers,
      body: JSON.stringify({ origin: xy(points[0]), destination: xy(points.at(-1)), waypoints: via.map((p, i) => ({ name: String(i), ...xy(p) })), summary: true }),
    });
  const j = await r.json().catch(() => null);
  if (!r.ok) return reply(502, { error: `카카오 ${r.status} ${j?.msg ?? j?.message ?? ""}`.trim() });
  const route = j?.routes?.[0];
  if (route?.result_code !== 0 || route.sections?.length !== points.length - 1) return reply(422, { error: route?.result_msg ?? "길을 못 찾았어요" });
  return reply(200, { legs: route.sections.map((s: { distance: number; duration: number }) => ({ m: s.distance, s: s.duration })) });
});
