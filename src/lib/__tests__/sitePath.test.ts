import { describe, expect, it } from 'vitest';
import { parseSitePath, sitePaths } from '../sitePath';

describe('site paths', () => {
  it('reads the pages of the homepage', () => {
    expect(parseSitePath('/')).toEqual({ name: 'home' });
    expect(parseSitePath('/info')).toEqual({ name: 'home' });
    expect(parseSitePath('/info/')).toEqual({ name: 'home' });
    expect(parseSitePath('/info/schedule')).toEqual({ name: 'schedule' });
    expect(parseSitePath('/info/squad')).toEqual({ name: 'squad' });
    expect(parseSitePath('/info/squad/10')).toEqual({ name: 'player', number: '10' });
    expect(parseSitePath('/info/squad/10/')).toEqual({ name: 'player', number: '10' });
    expect(parseSitePath('/info/media')).toEqual({ name: 'media' });
  });

  it('falls back to home for anything unknown and survives bad escapes', () => {
    expect(parseSitePath('/info/nothing')).toEqual({ name: 'home' });
    expect(parseSitePath('/other')).toEqual({ name: 'home' });
    expect(parseSitePath('/info/squad/%E0%A4%A')).toEqual({ name: 'player', number: '%E0%A4%A' });
  });

  it('builds paths that read back the same', () => {
    expect(parseSitePath(sitePaths.player('7'))).toEqual({ name: 'player', number: '7' });
    expect(parseSitePath(sitePaths.player('a b'))).toEqual({ name: 'player', number: 'a b' });
    expect(parseSitePath(sitePaths.squad)).toEqual({ name: 'squad' });
  });
});
