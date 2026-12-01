import type { AnchorHTMLAttributes, MouseEvent, ReactNode } from 'react';
import { formatStamp } from '../../lib/matches';
import { OUTCOME_LABEL, type Outcome } from '../../lib/dashboard';
import { navigateSite } from '../../lib/sitePath';
import type { PublicOverview, PublicPlayer } from '../../types';

export const CLUB = 'YEONMU FC';

export const outcome = (us: number, opp: number): Outcome => (us > opp ? 'win' : us < opp ? 'lose' : 'draw');

export const POS_LABEL: Record<PublicPlayer['pos'], string> = { GK: '골키퍼', DF: '수비수', MF: '미드필더', FW: '공격수' };
export const POS_ORDER: PublicPlayer['pos'][] = ['GK', 'DF', 'MF', 'FW'];

/** A link inside the homepage: opens the page without reloading, but still works as a normal link (new tab, copy). */
export function SiteLink({ to, children, onClick, ...rest }: { to: string; children: ReactNode } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>) {
  const click = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || rest.target === '_blank') return;
    e.preventDefault();
    navigateSite(to);
  };
  return <a href={to} onClick={click} {...rest}>{children}</a>;
}

export const initials = (name: string) => name.replace(/\s+/g, '').slice(0, 2);

/** The photo slot of a player: the picture once the club has added one, the shirt number until then. */
export function Portrait({ player, large = false }: { player: Pick<PublicPlayer, 'number' | 'name' | 'photo'>; large?: boolean }) {
  const photo = player.photo;
  return photo ? (
    <span className={`portrait has-photo${large ? ' large' : ''}`}>
      <img src={large ? photo.big : photo.small} alt={`${player.name} 선수 사진`} loading={large ? 'eager' : 'lazy'} decoding="async" />
    </span>
  ) : (
    <span className={`portrait${large ? ' large' : ''}`} role="img" aria-label={`${player.name} 사진 (준비 중)`}>
      <b aria-hidden>{player.number}</b>
    </span>
  );
}

/** Finished matches, newest first. `limit` shows only the latest few. */
export function ResultList({ results, limit }: { results: NonNullable<PublicOverview['results']>; limit?: number }) {
  const rows = limit ? results.slice(0, limit) : results;
  return (
    <ul className="result-list pub-results">
      {rows.map((m, i) => {
        const o = outcome(m.ourScore, m.oppScore);
        return (
          <li key={i}>
            <div className="pub-row">
              <span className={`res-badge ${o}`}>{OUTCOME_LABEL[o]}</span>
              <span className="res-main">
                <strong>vs {m.opponent}</strong>
                <small className="muted">{formatStamp(m.kickoff).slice(0, 13)}{m.venue ? ` · ${m.venue}` : ''}</small>
              </span>
              <span className={`score ${o}`}>{m.ourScore}:{m.oppScore}</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Title band of the inner pages. */
export function PageHead({ label, title, children }: { label: string; title: string; children?: ReactNode }) {
  return (
    <section className="site-title" aria-label={title}>
      <div className="site-title-in">
        <small>{label}</small>
        <h1>{title}</h1>
        {children}
      </div>
    </section>
  );
}

export function SectionHead({ title, aside }: { title: string; aside?: ReactNode }) {
  return <div className="media-head"><h2>{title}</h2>{aside}</div>;
}

export function Notice({ children }: { children: ReactNode }) {
  return <section className="card notice-card"><p className="muted">{children}</p></section>;
}

/** Grey blocks in the shape of the content while the server answers. */
export function RowsSkeleton({ rows = 6, label }: { rows?: number; label: string }) {
  return (
    <section className="media-sec" aria-busy="true" aria-label={label}>
      <div className="card"><ul className="result-list pub-results" aria-hidden>
        {Array.from({ length: rows }, (_, i) => <li key={i}><div className="pub-row"><i className="sk sk-circle" /><span className="sk-stack"><i className="sk sk-line w55" /><i className="sk sk-line w40" /></span><i className="sk sk-score" /></div></li>)}
      </ul></div>
    </section>
  );
}

export function SquadSkeleton() {
  return (
    <section className="media-sec" aria-busy="true" aria-label="선수단을 불러오는 중">
      <ul className="squad-grid" aria-hidden>
        {Array.from({ length: 8 }, (_, i) => <li key={i}><div className="player-card"><i className="sk sk-tile" /><i className="sk sk-line w60" /><i className="sk sk-line w30" /></div></li>)}
      </ul>
    </section>
  );
}
