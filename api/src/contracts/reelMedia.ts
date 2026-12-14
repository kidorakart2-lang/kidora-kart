export interface ReelItem {
  poster?: string;
  href?: string;
  title?: string;
  videoUrl?: string;
}

export type ReelMedia =
  | { kind: "instagram"; src: string; href: string }
  | { kind: "youtube"; src: string; href: string; poster: string }
  | { kind: "video"; src: string };

export function safeReelUrl(value?: string) {
  if (typeof value !== "string") return undefined;
  const url = value.trim();
  if (!url || /[\s\\]/.test(url)) return undefined;
  if (url.startsWith("/") && !url.startsWith("//")) return url;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:" && !parsed.username && !parsed.password && !parsed.port) return parsed.href;
  } catch { /* Ignore malformed saved URLs. */ }
  return undefined;
}

function videoSource(value?: string) {
  const url = safeReelUrl(value);
  return url && /\.(mp4|webm)$/i.test(new URL(url, "https://ratnavya.in").pathname) ? url : undefined;
}

export function reelMedia({ href, videoUrl }: ReelItem): ReelMedia | undefined {
  const direct = videoSource(videoUrl) || videoSource(href);
  if (direct) return { kind: "video", src: direct };
  const link = safeReelUrl(href);
  if (!link || link.startsWith("/")) return undefined;
  const url = new URL(link);
  const { hostname, pathname } = url;

  if (["instagram.com", "www.instagram.com", "m.instagram.com"].includes(hostname)) {
    const match = /^\/(reels?|p|tv)\/([\w-]{1,40})(?:\/embed(?:\/captioned)?)?\/?$/.exec(pathname);
    if (!match) return undefined;
    const path = match[1] === "reels" ? "reel" : match[1];
    const canonical = `https://www.instagram.com/${path}/${match[2]}/`;
    return { kind: "instagram", src: canonical + "embed/", href: canonical };
  }

  let id: string | null | undefined;
  if (hostname === "youtu.be") {
    id = /^\/([\w-]+)\/?$/.exec(pathname)?.[1];
  } else if (["youtube.com", "www.youtube.com", "m.youtube.com", "www.youtube-nocookie.com"].includes(hostname)) {
    id = pathname === "/watch" ? url.searchParams.get("v") : /^\/(?:shorts|embed)\/([\w-]+)\/?$/.exec(pathname)?.[1];
  }
  if (!id || !/^[\w-]{11}$/.test(id)) return undefined;
  return {
    kind: "youtube",
    src: `https://www.youtube-nocookie.com/embed/${id}`,
    href: `https://www.youtube.com/watch?v=${id}`,
    poster: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
  };
}
