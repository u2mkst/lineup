import { describe, expect, it } from 'vitest';
import { parseInstagramPosts, postEmbedUrl } from '../instagramPosts';

describe('instagram post list', () => {
  it('reads post, reel and account-prefixed links and bare codes, keeping order and dropping duplicates', () => {
    const r = parseInstagramPosts([
      'https://www.instagram.com/suwonyeonmufc_u13/p/Df38_YeRBT5/',
      'https://instagram.com/reel/DfMN2DryaIk/?igsh=abc',
      'Del2QmfynLB',
      'https://www.instagram.com/p/Df38_YeRBT5/?img_index=2',
    ].join('\n'));
    expect(r.codes).toEqual(['Df38_YeRBT5', 'DfMN2DryaIk', 'Del2QmfynLB']);
    expect(r.rejected).toEqual([]);
  });

  it('accepts commas, and reports what it could not read', () => {
    const r = parseInstagramPosts('DeQbyXEy8a5, https://example.com/p/xyz, hello world, https://www.instagram.com/suwonyeonmufc_u13/');
    expect(r.codes).toEqual(['DeQbyXEy8a5', 'hello', 'world']);
    expect(r.rejected).toEqual(['https://example.com/p/xyz', 'https://www.instagram.com/suwonyeonmufc_u13/']);
  });

  it('keeps at most six and says so', () => {
    const r = parseInstagramPosts(Array.from({ length: 8 }, (_, i) => `https://www.instagram.com/p/CODE${i}abcde/`).join('\n'));
    expect(r.codes).toHaveLength(6);
    expect(r.truncated).toBe(true);
  });

  it('builds the official embed address', () => {
    expect(postEmbedUrl('DeQbyXEy8a5')).toBe('https://www.instagram.com/p/DeQbyXEy8a5/embed/');
  });
});
