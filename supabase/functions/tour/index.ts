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

type Row = { tAtsNm: string; rlteTatsNm: string; rlteCtgryLclsNm: string; rlteSignguNm: string; rlteRank: string };
const YM = ["202504", "202503"]; // 자료가 있는 마지막 달부터 (공식 안내: 2025년 4월까지)

/** 이어서 많이 가는 곳 (관광공사 '관광지별 연관 관광지', 티맵 이동 기록). codes: 시군구 코드들. 행정구역이 바뀐 곳은 예전 코드도 함께 와서, 자료가 나오는 첫 코드를 씀
 *  → { items: [[중심 관광지, 이어서 간 곳, 종류, 시군구 이름, 순위], …] } */
async function related(key: string, codes: unknown): Promise<Response> {
  const reply = (status: number, b: object) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });
  if (!Array.isArray(codes) || !codes.length || codes.length > 3 || !codes.every((c) => /^\d{5}$/.test(c))) return reply(400, { error: "bad codes" });
  const page = async (code: string, baseYm: string, pageNo: number) => {
    const q = new URLSearchParams({ serviceKey: key, MobileOS: "ETC", MobileApp: "kimgane", _type: "json", numOfRows: "1000", pageNo: String(pageNo), baseYm, areaCd: code.slice(0, 2), signguCd: code });
    const raw = await (await fetch(`https://apis.data.go.kr/B551011/TarRlteTarService1/areaBasedList1?${q}`)).text();
    let body;
    try { body = JSON.parse(raw)?.response?.body; } catch { /* 신청 전이거나 한도를 넘으면 XML·글자로 옴 */ }
    if (!body) throw new Error(raw.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 120));
    return { total: Number(body.totalCount) || 0, rows: [body.items?.item ?? []].flat() as Row[] };
  };
  try {
    for (const code of codes) {
      for (const ym of YM) {
        const first = await page(code, ym, 1);
        if (!first.rows.length) continue;
        const more = await Promise.all(Array.from({ length: Math.min(4, Math.ceil(first.total / 1000) - 1) }, (_, i) => page(code, ym, i + 2)));
        const n = new Map<string, number>(); // 곳마다·종류마다 5위까지만
        const rows = [first, ...more].flatMap((p) => p.rows).sort((a, b) => Number(a.rlteRank) - Number(b.rlteRank)).filter((x) => {
          const k = `${x.tAtsNm}|${x.rlteCtgryLclsNm}`;
          n.set(k, (n.get(k) ?? 0) + 1);
          return n.get(k)! <= 5;
        });
        return reply(200, { items: rows.map((x) => [x.tAtsNm, x.rlteTatsNm, x.rlteCtgryLclsNm, x.rlteSignguNm, Number(x.rlteRank)]) });
      }
    }
    return reply(200, { items: [] });
  } catch (e) {
    return reply(502, { error: String((e as Error).message ?? e) });
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (!(await isMember(req))) return new Response('{"error":"로그인이 필요해요"}', { status: 401, headers: { ...CORS, "Content-Type": "application/json" } });
  const { op, params, codes } = await req.json().catch(() => ({}));
  // 경로 조작 막기: 기능 이름은 영문+숫자만
  if (typeof op !== "string" || !/^[a-zA-Z]+\d?$/.test(op)) return new Response('{"error":"bad op"}', { status: 400, headers: CORS });
  // 포털 키에 %가 들어 있으면(인코딩 키) URLSearchParams가 한 번 더 인코딩해 망가지므로 원래 글자로 되돌림
  const raw = (Deno.env.get("TOUR_API_KEY") ?? "").trim();
  const key = raw.includes("%") ? decodeURIComponent(raw) : raw;
  if (op === "related") return await related(key, codes);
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
