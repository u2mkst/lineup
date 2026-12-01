import { describe, expect, it } from 'vitest';
import { isHandle, parseProfileEmbed } from '../../../api/instagram';

/** A profile embed page the way Instagram serves it: the data is JSON inside a JSON string. */
const page = (media: unknown[]) => {
  const inner = JSON.stringify({ context: { username: 'yeonmufc', graphql_media: media.map(m => ({ shortcode_media: m })) } });
  return `<html><script>{"isProfileEmbed":true,"contextJSON":${JSON.stringify(inner)},"x":1}</script></html>`;
};
const post = (code: string, extra: object = {}) => ({
  shortcode: code, display_url: `https://cdn.test/${code}-full.jpg`, is_video: false, taken_at_timestamp: 1795992455,
  edge_media_to_caption: { edges: [{ node: { text: `𝗡𝗢𝗧𝗜𝗖𝗘\n\n#연무중학교 ${code}` } }] }, ...extra,
});

describe('instagram profile embed', () => {
  it('reads code, picture, caption and date, newest first', () => {
    const posts = parseProfileEmbed(page([post('DgV7_IBzD6n'), post('DgU6gRiTbyP', { is_video: true })]));
    expect(posts).toHaveLength(2);
    expect(posts[0]).toEqual({ code: 'DgV7_IBzD6n', thumbnail: 'https://cdn.test/DgV7_IBzD6n-full.jpg', caption: '𝗡𝗢𝗧𝗜𝗖𝗘\n\n#연무중학교 DgV7_IBzD6n', takenAt: '2026-11-29T22:47:35.000Z', video: false });
    expect(posts[1].video).toBe(true);
  });

  it('prefers the smallest sharp rendition and caps the list', () => {
    const sized = post('AAAAAAAAA1', { display_resources: [{ src: 'https://cdn.test/w1080.jpg', config_width: 1080 }, { src: 'https://cdn.test/w640.jpg', config_width: 640 }, { src: 'https://cdn.test/w320.jpg', config_width: 320 }] });
    expect(parseProfileEmbed(page([sized]))[0].thumbnail).toBe('https://cdn.test/w640.jpg');
    const many = Array.from({ length: 12 }, (_, i) => post(`CODE${String(i).padStart(6, '0')}`));
    expect(parseProfileEmbed(page(many), 6)).toHaveLength(6);
  });

  it('skips unusable posts and survives garbage', () => {
    expect(parseProfileEmbed(page([{ display_url: 'https://cdn.test/x.jpg' }, post('bad code!'), post('GOODCODE1', { display_url: 'http://insecure.test/x.jpg' })]))).toEqual([]);
    expect(parseProfileEmbed('<html>login wall</html>')).toEqual([]);
    expect(parseProfileEmbed('"contextJSON":"{not json')).toEqual([]);
  });

  it('validates the handle', () => {
    expect(isHandle('yeonmufc')).toBe(true);
    expect(isHandle('suwonyeonmufc_u13')).toBe(true);
    expect(isHandle('a/b')).toBe(false);
    expect(isHandle('')).toBe(false);
  });
});
