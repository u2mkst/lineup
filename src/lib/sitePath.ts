import { useEffect, useState } from 'react';

/** The pages of the club homepage. They live at real paths (/info, /info/schedule, /info/squad/10) so each can be shared. */
export type SitePage =
  | { name: 'home' }
  | { name: 'schedule' }
  | { name: 'squad' }
  | { name: 'player'; number: string }
  | { name: 'media' };

const seg = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };

/** "/" and "/info" are the home page; anything unknown is the home page too. */
export function parseSitePath(pathname = location.pathname): SitePage {
  const [root, page = '', arg = ''] = pathname.replace(/\/+$/, '').split('/').slice(1);
  if (root !== 'info') return { name: 'home' };
  switch (page) {
    case 'schedule': return { name: 'schedule' };
    case 'squad': return arg ? { name: 'player', number: seg(arg) } : { name: 'squad' };
    case 'media': return { name: 'media' };
    default: return { name: 'home' };
  }
}

export const sitePaths = {
  home: '/info',
  schedule: '/info/schedule',
  squad: '/info/squad',
  player: (number: string) => `/info/squad/${encodeURIComponent(number)}`,
  media: '/info/media',
};

const EVENT = 'site-navigate';

/** Moves to another page of the homepage without reloading it. */
export function navigateSite(path: string) {
  if (path === location.pathname) { window.scrollTo(0, 0); return; }
  history.pushState(null, '', path);
  window.dispatchEvent(new Event(EVENT));
  window.scrollTo(0, 0);
}

export function useSitePage(): SitePage {
  const [page, setPage] = useState<SitePage>(() => parseSitePath());
  useEffect(() => {
    const on = () => setPage(parseSitePath());
    window.addEventListener('popstate', on);
    window.addEventListener(EVENT, on);
    return () => { window.removeEventListener('popstate', on); window.removeEventListener(EVENT, on); };
  }, []);
  return page;
}
