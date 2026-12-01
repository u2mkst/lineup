export const MAX_POSTS = 6;

export interface ParsedPosts {
  codes: string[];
  /** lines that were not an Instagram post link or code */
  rejected: string[];
  /** more than MAX_POSTS were given; the first ones are kept */
  truncated: boolean;
}

const CODE = /^[A-Za-z0-9_-]{5,20}$/;
const URL_RE = /instagram\.com\/(?:[A-Za-z0-9._]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]{5,20})/i;

/** Post links (or bare codes), one per line or separated by commas/spaces → post codes, newest first, no duplicates. */
export function parseInstagramPosts(text: string): ParsedPosts {
  const codes: string[] = [];
  const rejected: string[] = [];
  for (const raw of text.split(/[\n,]+|\s{2,}/).map(s => s.trim()).filter(Boolean)) {
    for (const part of raw.split(/\s+/).filter(Boolean)) {
      const code = URL_RE.exec(part)?.[1] ?? (CODE.test(part) && !/[./:]/.test(part) ? part : null);
      if (!code) rejected.push(part);
      else if (!codes.includes(code)) codes.push(code);
    }
  }
  return { codes: codes.slice(0, MAX_POSTS), rejected, truncated: codes.length > MAX_POSTS };
}

export const postUrl = (code: string) => `https://www.instagram.com/p/${code}/`;
export const postEmbedUrl = (code: string) => `https://www.instagram.com/p/${code}/embed/`;
export const profileEmbedUrl = (handle: string) => `https://www.instagram.com/${handle}/embed/`;
