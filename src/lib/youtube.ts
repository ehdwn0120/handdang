// youtu.be/ID, youtube.com/watch?v=ID, /shorts/ID, /live/ID, /embed/ID, &t=1m30s
export type YtRef = { id: string; start: number | null; url: string };

function parseT(t: string | null): number | null {
  if (!t) return null;
  if (/^\d+$/.test(t)) return Number(t);
  const m = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  if (!m) return null;
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) || null;
}

export function parseYouTube(input: string): YtRef | null {
  let u: URL;
  try {
    u = new URL(input.trim().replace(/^(?!https?:\/\/)/, "https://"));
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^(www|m|music)\./, "");
  let id: string | null = null;
  if (host === "youtu.be") id = u.pathname.slice(1).split("/")[0];
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (u.pathname === "/watch") id = u.searchParams.get("v");
    else {
      const m = u.pathname.match(/^\/(shorts|live|embed|v)\/([^/?#]+)/);
      if (m) id = m[2];
    }
  }
  if (!id || !/^[\w-]{11}$/.test(id)) return null;
  const start = parseT(u.searchParams.get("t") ?? u.searchParams.get("start"));
  return { id, start, url: `https://www.youtube.com/watch?v=${id}${start ? `&t=${start}s` : ""}` };
}

export const ytThumb = (id: string, q: "mq" | "hq" | "maxres" = "hq") => `https://i.ytimg.com/vi/${id}/${q}default.jpg`;

export function ytEmbed(id: string, start: number | null) {
  const p = new URLSearchParams({ autoplay: "1", rel: "0", playsinline: "1" });
  if (start) p.set("start", String(start));
  return `https://www.youtube-nocookie.com/embed/${id}?${p}`;
}

/** 제목 가져오기 (oEmbed, 키 불필요). 실패하면 null → 사용자가 직접 입력 */
export async function ytTitle(id: string): Promise<string | null> {
  try {
    const r = await fetch(
      `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`,
    );
    if (!r.ok) return null;
    const j = await r.json();
    return j.title ?? null;
  } catch {
    return null;
  }
}
