/**
 * Latest uploads of a YouTube channel, for the club homepage.
 *
 *   GET /api/youtube?handle=yeonmufc      (or ?channel=UC…)
 *
 * Browsers cannot read YouTube's public feed (CORS), so this function does it: it finds the channel id from the
 * handle, reads the channel's public RSS feed and returns a small JSON. No API key is needed. Answers are cached on
 * Vercel's CDN for 15 minutes so the channel is not asked on every visit.
 */

const HANDLE = /^[A-Za-z0-9._-]{1,40}$/;
const CHANNEL = /^UC[\w-]{22}$/;
const UA = 'Mozilla/5.0 (compatible; ClubHomepage/1.0)';

export const isHandle = (s: string) => HANDLE.test(s);
export const isChannelId = (s: string) => CHANNEL.test(s);

export interface Video {
  id: string;
  title: string;
  published: string;
  thumbnail: string;
  views: number | null;
}

const decode = (s: string) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&');

/** The channel id inside a channel page's HTML (canonical link first, then the embedded page data). */
export function findChannelId(html: string): string | null {
  const patterns = [
    /<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/,
    /"externalId":"(UC[\w-]{22})"/,
    /"channelId":"(UC[\w-]{22})"/,
    /youtube\.com\/channel\/(UC[\w-]{22})/,
  ];
  for (const re of patterns) {
    const m = re.exec(html);
    if (m) return m[1];
  }
  return null;
}

/** Entries of a channel's Atom feed, newest first, at most `limit`. */
export function parseFeed(xml: string, limit = 9): { title: string; videos: Video[] } {
  const channelTitle = decode(/<title>([^<]*)<\/title>/.exec(xml)?.[1] ?? '');
  const videos: Video[] = [];
  for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const body = m[1];
    const id = /<yt:videoId>([\w-]{6,20})<\/yt:videoId>/.exec(body)?.[1];
    if (!id) continue;
    const views = /<media:statistics views="(\d+)"/.exec(body)?.[1];
    videos.push({
      id,
      title: decode(/<title>([^<]*)<\/title>/.exec(body)?.[1] ?? ''),
      published: /<published>([^<]+)<\/published>/.exec(body)?.[1] ?? '',
      thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      views: views ? Number(views) : null,
    });
    if (videos.length >= limit) break;
  }
  return { title: channelTitle, videos };
}

const json = (body: unknown, status: number, cache: string) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cache, 'Access-Control-Allow-Origin': '*' } });

const OK = 'public, s-maxage=900, stale-while-revalidate=86400';
const FAIL = 'public, s-maxage=60';

async function get(url: string): Promise<Response> {
  return fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'ko,en;q=0.8', Cookie: 'CONSENT=YES+1' }, signal: AbortSignal.timeout(8000), redirect: 'follow' });
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const handle = (url.searchParams.get('handle') ?? '').replace(/^@/, '').trim();
  let channel = (url.searchParams.get('channel') ?? '').trim();
  if (channel && !isChannelId(channel)) return json({ error: 'bad_channel' }, 400, FAIL);
  if (!channel && !isHandle(handle)) return json({ error: 'bad_handle' }, 400, FAIL);

  try {
    if (!channel) {
      const page = await get(`https://www.youtube.com/@${handle}`);
      if (!page.ok) return json({ error: 'channel_not_found' }, 404, FAIL);
      channel = findChannelId(await page.text()) ?? '';
      if (!channel) return json({ error: 'channel_not_found' }, 404, FAIL);
    }
    const feed = await get(`https://www.youtube.com/feeds/videos.xml?channel_id=${channel}`);
    if (!feed.ok) return json({ error: 'feed_unavailable' }, 502, FAIL);
    const { title, videos } = parseFeed(await feed.text());
    return json({ channelId: channel, channelTitle: title, videos }, 200, OK);
  } catch {
    return json({ error: 'unreachable' }, 502, FAIL);
  }
}
