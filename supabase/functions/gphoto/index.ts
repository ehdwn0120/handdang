// 구글 장소 사진 대신 불러 주기. 키는 Supabase 비밀값 GOOGLE_PLACES_KEY (코드에 없음)
// 로그인한 사람만 부를 수 있음 (Supabase가 JWT 확인)
// 가게 이름 + 좌표 → 그 근처(300m)에서 같은 이름 가게의 첫 사진 주소와 사진 올린 사람 이름
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const { name, lat, lng } = await req.json().catch(() => ({}));
  if (typeof name !== "string" || !name.trim() || name.length > 60 || typeof lat !== "number" || typeof lng !== "number") {
    return json({ error: "bad input" }, 400);
  }
  const key = Deno.env.get("GOOGLE_PLACES_KEY") ?? "";
  const s = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": "places.displayName,places.photos" },
    body: JSON.stringify({
      textQuery: name, languageCode: "ko", maxResultCount: 1,
      locationBias: { circle: { center: { latitude: lat, longitude: lng }, radius: 300 } },
    }),
  });
  if (!s.ok) return json({ error: `search ${s.status}`, detail: (await s.text()).slice(0, 200) }, s.status);
  const place = (await s.json()).places?.[0];
  const photo = place?.photos?.[0];
  if (!photo) return json({ found: false });
  const m = await fetch(`https://places.googleapis.com/v1/${photo.name}/media?maxWidthPx=800&skipHttpRedirect=true&key=${key}`);
  if (!m.ok) return json({ error: `photo ${m.status}` }, m.status);
  const { photoUri } = await m.json();
  return json({
    found: true,
    place: place.displayName?.text ?? "",
    uri: photoUri,
    author: photo.authorAttributions?.[0]?.displayName ?? "",
  });
});
