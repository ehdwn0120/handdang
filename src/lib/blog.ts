/** 블로그 링크 다듬기: 붙여넣은 글에서 주소만 뽑고, 어디 블로그인지 이름 붙이기 */
export type BlogRef = { url: string; title: string };

export function parseBlog(text: string): string[] {
  const urls: string[] = [...(text.match(/https?:\/\/[^\s<>"']+/g) ?? [])];
  // 'naver.me/xxx'처럼 http 없이 붙여 넣은 것도
  if (!urls.length) {
    const t = text.trim();
    if (/^[\w-]+(\.[\w-]+)+\/\S*$/.test(t)) urls.push("https://" + t);
  }
  return urls.map((u) => u.replace(/[),.]+$/, ""));
}

export function blogSite(url: string): string {
  try {
    const h = new URL(url).hostname.replace(/^www\./, "");
    if (h.endsWith("blog.naver.com") || h === "naver.me") return "네이버 블로그";
    if (h.endsWith("tistory.com")) return "티스토리";
    if (h.endsWith("brunch.co.kr")) return "브런치";
    if (h.endsWith("instagram.com")) return "인스타그램";
    if (h.endsWith("velog.io")) return "velog";
    return h;
  } catch {
    return "링크";
  }
}

/** 네이버 블로그 주소에서 블로그 아이디 (제목 대신 보여 주기용) */
export function blogAuthor(url: string): string {
  try {
    const u = new URL(url);
    const id = u.searchParams.get("blogId") ?? (u.hostname.endsWith("blog.naver.com") ? u.pathname.split("/")[1] : "");
    return id && id !== "PostView.naver" ? id : "";
  } catch {
    return "";
  }
}
