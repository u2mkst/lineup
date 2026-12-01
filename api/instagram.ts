/**
 * Latest posts of the club's Instagram account, as photo cards for the homepage.
 *
 *   GET /api/instagram?handle=yeonmufc
 *
 * Instagram has no public list API. The account's public profile embed page (the one Instagram offers for putting a
 * profile on another site) carries its latest posts as JSON, so this function reads that and returns a small list:
 * post code, picture, caption and date. Answers are cached on Vercel's CDN for 15 minutes. When Instagram refuses
 * (private account, blocked server), the page falls back to Instagram's own post embeds.
 */

const HANDLE = /^[A-Za-z0-9._]{1,30}$/;
const UA = 'Mozilla/5.0 (compatible; ClubHomepage/1.0)';

export const isHandle = (s: string) => HANDLE.test(s);

export interface IgPost {
  code: string;
  thumbnail: string;
  caption: string;
  takenAt: string;
  video: boolean;
}

/** The JSON string literal that follows `"contextJSON":` in the embed page, decoded twice (it is JSON inside JSON). */
function contextOf(html: string): { posts?: unknown[] } | null {
  const key = '"contextJSON":';
  const at = html.indexOf(key);
  if (at < 0) return null;
  let start = at + key.length;
  if (html[start] !== '"') return null;
  let end = start + 1;
  while (end < html.length) {
    if (html[end] === '\\') { end += 2; continue; }
    if (html[end] === '"') break;
    end++;
  }
  try {
    const inner = JSON.parse(html.slice(start, end + 1)) as string;
    const ctx = (JSON.parse(inner) as { context?: { graphql_media?: unknown[] } }).context;
    return ctx ? { posts: ctx.graphql_media ?? [] } : null;
  } catch {
    return null;
  }
}

interface Media {
  shortcode?: string;
  display_url?: string;
  display_resources?: { src: string; config_width: number }[];
  is_video?: boolean;
  taken_at_timestamp?: number;
  edge_media_to_caption?: { edges?: { node?: { text?: string } }[] };
}

/** Posts (newest first, at most `limit`) found in a profile embed page; [] when the page has none. */
export function parseProfileEmbed(html: string, limit = 6): IgPost[] {
  const ctx = contextOf(html);
  const out: IgPost[] = [];
  for (const item of ctx?.posts ?? []) {
    const m = (item as { shortcode_media?: Media }).shortcode_media;
    if (!m?.shortcode || !/^[\w-]{5,20}$/.test(m.shortcode)) continue;
    // the smallest rendition that is still sharp on a card
    const sized = (m.display_resources ?? []).filter(r => r.config_width >= 480).sort((a, b) => a.config_width - b.config_width)[0];
    const thumbnail = sized?.src ?? m.display_url ?? '';
    if (!/^https:\/\//.test(thumbnail)) continue;
    out.push({
      code: m.shortcode,
      thumbnail,
      caption: (m.edge_media_to_caption?.edges?.[0]?.node?.text ?? '').trim(),
      takenAt: m.taken_at_timestamp ? new Date(m.taken_at_timestamp * 1000).toISOString() : '',
      video: !!m.is_video,
    });
    if (out.length >= limit) break;
  }
  return out;
}

const json = (body: unknown, status: number, cache: string) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cache, 'Access-Control-Allow-Origin': '*' } });

const OK = 'public, s-maxage=900, stale-while-revalidate=86400';
const FAIL = 'public, s-maxage=60';

export async function GET(request: Request): Promise<Response> {
  const handle = (new URL(request.url).searchParams.get('handle') ?? '').replace(/^@/, '').trim();
  if (!isHandle(handle)) return json({ error: 'bad_handle' }, 400, FAIL);
  try {
    const res = await fetch(`https://www.instagram.com/${handle}/embed/`, { headers: { 'User-Agent': UA, 'Accept-Language': 'ko,en;q=0.8' }, signal: AbortSignal.timeout(8000), redirect: 'follow' });
    if (!res.ok) return json({ error: 'unavailable' }, 502, FAIL);
    const posts = parseProfileEmbed(await res.text());
    if (posts.length === 0) return json({ error: 'no_posts' }, 502, FAIL);
    return json({ handle, posts }, 200, OK);
  } catch {
    return json({ error: 'unreachable' }, 502, FAIL);
  }
}
