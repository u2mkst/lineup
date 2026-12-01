import { describe, expect, it } from 'vitest';
import { findChannelId, isChannelId, isHandle, parseFeed } from '../../../api/youtube';

const FEED = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/" xmlns="http://www.w3.org/2005/Atom">
 <title>연무FC &amp; Friends</title>
 <entry>
  <id>yt:video:AbCdEfGhIjK</id><yt:videoId>AbCdEfGhIjK</yt:videoId>
  <title>11/18 vs 상현중 7-5 하이라이트 &amp; 인터뷰</title>
  <published>2026-11-19T03:00:00+00:00</published>
  <media:group><media:title>x</media:title><media:community><media:statistics views="1234"/></media:community></media:group>
 </entry>
 <entry>
  <yt:videoId>ZyXwVuTsRqP</yt:videoId><title>8/17 14-1</title><published>2026-08-18T03:00:00+00:00</published>
 </entry>
 <entry><title>no id</title></entry>
</feed>`;

describe('youtube feed', () => {
  it('reads the newest videos with decoded titles, thumbnails and views', () => {
    const { title, videos } = parseFeed(FEED);
    expect(title).toBe('연무FC & Friends');
    expect(videos).toHaveLength(2);
    expect(videos[0]).toEqual({ id: 'AbCdEfGhIjK', title: '11/18 vs 상현중 7-5 하이라이트 & 인터뷰', published: '2026-11-19T03:00:00+00:00', thumbnail: 'https://i.ytimg.com/vi/AbCdEfGhIjK/hqdefault.jpg', views: 1234 });
    expect(videos[1].views).toBeNull();
  });

  it('caps the list and survives garbage', () => {
    const many = '<feed>' + Array.from({ length: 20 }, (_, i) => `<entry><yt:videoId>vid${String(i).padStart(8, '0')}</yt:videoId><title>t${i}</title></entry>`).join('') + '</feed>';
    expect(parseFeed(many, 5).videos).toHaveLength(5);
    expect(parseFeed('not xml at all').videos).toEqual([]);
  });

  it('finds the channel id in a channel page', () => {
    const id = 'UCabcdefghijklmnopqrstuv';
    expect(findChannelId(`<head><link rel="canonical" href="https://www.youtube.com/channel/${id}"></head>`)).toBe(id);
    expect(findChannelId(`..."externalId":"${id}","x":1`)).toBe(id);
    expect(findChannelId('<html>nothing here</html>')).toBeNull();
  });

  it('only accepts well-formed handles and channel ids (no way to point the function elsewhere)', () => {
    expect(isHandle('yeonmufc')).toBe(true);
    expect(isHandle('a.b_c-d')).toBe(true);
    for (const bad of ['', 'a b', 'a/b', '../x', 'x?y=1', 'a'.repeat(41), 'http://evil']) expect(isHandle(bad)).toBe(false);
    expect(isChannelId('UCabcdefghijklmnopqrstuv')).toBe(true);
    expect(isChannelId('UCshort')).toBe(false);
    expect(isChannelId('XXabcdefghijklmnopqrstuv')).toBe(false);
  });
});
