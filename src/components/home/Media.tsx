import { useEffect, useRef, useState } from 'react';
import { postEmbedUrl, postUrl } from '../../lib/instagramPosts';
import { socialLinks } from '../../lib/social';
import { IconExternal, IconInstagram, IconPlay, IconYoutube } from '../Icons';

interface Video { id: string; title: string; published: string; thumbnail: string }

const dot = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
};

/** Latest uploads of the club's channel: one big player and a row of thumbnails. Falls back to a link when the feed is unavailable. */
export function YoutubeSection({ handle, loading = false }: { handle: string; loading?: boolean }) {
  const [videos, setVideos] = useState<Video[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = useState(false);
  const url = socialLinks({}, { youtube: handle }).youtube;

  useEffect(() => {
    if (!handle) return;
    let live = true;
    setFailed(false);
    fetch(`/api/youtube?handle=${encodeURIComponent(handle)}`)
      .then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { videos?: Video[] }) => { if (live) setVideos(Array.isArray(d.videos) ? d.videos : []); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [handle]);

  const head = (
    <div className="media-head">
      <h2><IconYoutube width={24} height={24} /> MEDIA</h2>
      <a className="media-more" href={url.url} target="_blank" rel="noopener noreferrer">@{url.handle} <IconExternal width={14} height={14} /></a>
    </div>
  );

  const skeleton = (
    <div className="yt-layout" aria-hidden>
      <div><div className="yt-frame sk" /><i className="sk sk-line w60 tall gap" /><i className="sk sk-line w25" /></div>
      <ul className="yt-list">{Array.from({ length: 4 }, (_, i) => <li key={i}><div className="sk-thumb"><i className="sk sk-img" /><span className="sk-stack"><i className="sk sk-line w90" /><i className="sk sk-line w40" /></span></div></li>)}</ul>
    </div>
  );
  if (loading) return <section className="media-sec" id="media" aria-label="영상" aria-busy="true">{head}{skeleton}</section>;
  if (!handle || failed || (videos && videos.length === 0)) {
    return (
      <section className="media-sec" id="media" aria-label="영상">
        {head}
        <a className="media-fallback yt" href={url.url} target="_blank" rel="noopener noreferrer">
          <IconYoutube width={34} height={34} />
          <span><strong>유튜브 채널에서 영상 보기</strong><small>@{url.handle}</small></span>
          <IconExternal width={18} height={18} />
        </a>
      </section>
    );
  }
  if (!videos) {
    return <section className="media-sec" id="media" aria-label="영상" aria-busy="true">{head}{skeleton}</section>;
  }

  const main = videos[Math.min(current, videos.length - 1)];
  return (
    <section className="media-sec" id="media" aria-label="영상">
      {head}
      <div className="yt-layout">
        <div className="yt-main">
          <div className="yt-frame">
            {playing ? (
              <iframe src={`https://www.youtube-nocookie.com/embed/${main.id}?autoplay=1&rel=0`} title={main.title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
            ) : (
              <button type="button" className="yt-poster" onClick={() => setPlaying(true)} aria-label={`${main.title} 재생`}>
                <img src={main.thumbnail} alt="" loading="lazy" />
                <span className="yt-play"><IconPlay width={30} height={30} /></span>
              </button>
            )}
          </div>
          <h3 className="yt-title">{main.title}</h3>
          <small className="muted">{dot(main.published)}</small>
        </div>
        <ul className="yt-list" aria-label="최신 영상">
          {videos.slice(0, 8).map((v, i) => (
            <li key={v.id}>
              <button type="button" className={i === current ? 'on' : ''} onClick={() => { setCurrent(i); setPlaying(true); }} aria-label={`${v.title} 재생`}>
                <img src={v.thumbnail} alt="" loading="lazy" />
                <span><strong>{v.title}</strong><small>{dot(v.published)}</small></span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** Loads its children only when scrolled near, so six Instagram frames do not all load at once. */
function WhenVisible({ children, height }: { children: React.ReactNode; height: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    const io = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) { setSeen(true); io.disconnect(); } }, { rootMargin: '400px' });
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);
  return <div ref={ref} style={{ minHeight: height }}>{seen ? children : <div className="ig-wait" style={{ height }}><IconInstagram width={28} height={28} /></div>}</div>;
}

interface IgPost { code: string; thumbnail: string; caption: string; takenAt: string; video: boolean }

/** First line of the caption is the card title; the rest (hashtags and so on) is dropped. */
const captionTitle = (caption: string) => {
  const line = caption.split('\n').map(l => l.trim()).find(l => l && !l.startsWith('#')) ?? '';
  return line.length > 60 ? `${line.slice(0, 58)}…` : line;
};

/**
 * The club's latest Instagram posts as photo cards: picture, title, date. The pictures come from /api/instagram.
 * If that is unavailable, the posts the admin picked are shown with Instagram's own embeds, and failing that a link.
 */
export function InstagramSection({ handle, posts, loading = false }: { handle: string; posts: string[]; loading?: boolean }) {
  const url = socialLinks({}, { instagram: handle }).instagram;
  const [feed, setFeed] = useState<IgPost[] | null>(null);
  const [feedFailed, setFeedFailed] = useState(false);

  useEffect(() => {
    if (!handle) return;
    let live = true;
    setFeedFailed(false);
    fetch(`/api/instagram?handle=${encodeURIComponent(handle)}`)
      .then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { posts?: IgPost[] }) => { if (live) { if (Array.isArray(d.posts) && d.posts.length) setFeed(d.posts); else setFeedFailed(true); } })
      .catch(() => { if (live) setFeedFailed(true); });
    return () => { live = false; };
  }, [handle]);

  const head = (
    <div className="media-head">
      <h2><IconInstagram width={24} height={24} /> INSTAGRAM</h2>
      <a className="media-more" href={url.url} target="_blank" rel="noopener noreferrer">@{url.handle} <IconExternal width={14} height={14} /></a>
    </div>
  );
  const skeleton = (
    <div className="ig-grid" aria-hidden>{Array.from({ length: 6 }, (_, i) => <div className="ig-tile" key={i}><i className="sk sk-tile" /><i className="sk sk-line w80" /><i className="sk sk-line w30" /></div>)}</div>
  );

  if (loading || (!feed && !feedFailed && handle)) {
    return <section className="media-sec" id="instagram" aria-label="인스타그램" aria-busy="true">{head}{skeleton}</section>;
  }

  if (feed) {
    return (
      <section className="media-sec" id="instagram" aria-label="인스타그램">
        {head}
        <ul className="ig-grid" aria-label="최신 게시물">
          {feed.map(p => {
            const title = captionTitle(p.caption);
            return (
              <li key={p.code}>
                <a className="ig-tile" href={postUrl(p.code)} target="_blank" rel="noopener noreferrer" aria-label={`인스타그램 게시물 열기${title ? `: ${title}` : ''}`}>
                  <span className="ig-photo">
                    <img src={p.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" />
                    {p.video && <i className="ig-badge"><IconPlay width={14} height={14} /></i>}
                  </span>
                  <strong>{title || '새 게시물'}</strong>
                  <small>{dot(p.takenAt)}</small>
                </a>
              </li>
            );
          })}
        </ul>
        <a className="media-fallback ig slim" href={url.url} target="_blank" rel="noopener noreferrer">
          <IconInstagram width={26} height={26} />
          <span><strong>인스타그램에서 더 보기</strong><small>@{url.handle}</small></span>
          <IconExternal width={16} height={16} />
        </a>
      </section>
    );
  }

  return (
    <section className="media-sec" id="instagram" aria-label="인스타그램">
      {head}
      {posts.length === 0 ? (
        <a className="media-fallback ig" href={url.url} target="_blank" rel="noopener noreferrer">
          <IconInstagram width={34} height={34} />
          <span><strong>인스타그램에서 소식 보기</strong><small>@{url.handle}</small></span>
          <IconExternal width={18} height={18} />
        </a>
      ) : (
        <div className="ig-row" role="list">
          {posts.map(code => (
            <article className="ig-card" role="listitem" key={code}>
              <WhenVisible height={560}>
                <iframe src={postEmbedUrl(code)} title={`인스타그램 게시물 ${code}`} height={560} loading="lazy" scrolling="no" referrerPolicy="strict-origin-when-cross-origin" />
              </WhenVisible>
              <a className="ig-open" href={postUrl(code)} target="_blank" rel="noopener noreferrer">게시물 열기 <IconExternal width={13} height={13} /></a>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
