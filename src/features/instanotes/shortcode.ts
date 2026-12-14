// Instagram shortcodes are base64url-ish: letters, digits, "_" and "-".
const SHORTCODE = /^[A-Za-z0-9_-]{5,64}$/;
const PATH_PATTERNS = [
  /^\/(?:[A-Za-z0-9_.]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/,
];

export function isShortcode(value: string): boolean {
  return SHORTCODE.test(value);
}

// Returns the shortcode for /p/, /reel/, /reels/, /tv/ and /<user>/p/ links, else null.
// /share/ links are resolved separately because they need a network redirect.
export function shortcodeFromUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return isShortcode(raw) ? raw : null;
  }
  if (!/(^|\.)instagram\.com$/.test(url.hostname)) return null;
  for (const pattern of PATH_PATTERNS) {
    const match = url.pathname.match(pattern);
    if (match?.[1] && isShortcode(match[1])) return match[1];
  }
  return null;
}

export function isShareUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    return /(^|\.)instagram\.com$/.test(url.hostname) && url.pathname.startsWith("/share/");
  } catch {
    return false;
  }
}

export function canonicalUrl(shortcode: string): string {
  return `https://www.instagram.com/p/${shortcode}/`;
}
