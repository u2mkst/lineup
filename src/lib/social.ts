/**
 * The club's public channels. The handles saved in the admin page win; otherwise they can be set at build time with
 * VITE_INSTAGRAM_HANDLE and VITE_YOUTUBE_HANDLE; the default for both is yeonmufc.
 */
const HANDLE = /^[A-Za-z0-9._-]{1,40}$/;
const clean = (v: string | undefined, fallback: string) => {
  const s = (v ?? '').trim().replace(/^@/, '');
  return HANDLE.test(s) ? s : fallback;
};

export interface Social {
  instagram: { handle: string; url: string };
  youtube: { handle: string; url: string };
}

export function socialLinks(env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>, saved: { instagram?: string; youtube?: string } = {}): Social {
  // handles the club saved in the admin page win over the build-time defaults
  const ig = clean(saved.instagram || env.VITE_INSTAGRAM_HANDLE, 'yeonmufc');
  const yt = clean(saved.youtube || env.VITE_YOUTUBE_HANDLE, 'yeonmufc');
  return {
    instagram: { handle: ig, url: `https://www.instagram.com/${ig}/` },
    youtube: { handle: yt, url: `https://www.youtube.com/@${yt}` },
  };
}
