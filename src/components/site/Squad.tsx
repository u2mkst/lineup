import { formatStamp } from '../../lib/matches';
import { sitePaths } from '../../lib/sitePath';
import type { PublicOverview, PublicPlayer } from '../../types';
import { IconBack, IconChevronRight } from '../Icons';
import { Notice, POS_LABEL, POS_ORDER, PageHead, Portrait, SectionHead, SiteLink, SquadSkeleton, outcome } from './Chrome';

interface Props { data: PublicOverview | null; loading: boolean }

const WORD = { win: '승', draw: '무', lose: '패' } as const;

/** 선수단: everyone, by position. Each card opens that player's own page. */
export function SquadPage({ data, loading }: Props) {
  const squad = data?.squad;
  const year = data?.record?.year;
  return (
    <>
      <PageHead label="SQUAD" title="선수단">
        {squad && <p className="page-sub">{squad.length}명{year ? ` · ${year} 시즌` : ''}</p>}
      </PageHead>
      <main className="site-main">
        {loading ? <SquadSkeleton /> : !data?.enabled ? <Notice>지금은 공개 정보를 보여주지 않아요.</Notice> : !squad ? (
          <Notice>선수단 정보는 아직 공개되지 않았어요.</Notice>
        ) : squad.length === 0 ? <Notice>아직 등록된 선수가 없어요.</Notice> : (
          POS_ORDER.map(pos => {
            const list = squad.filter(p => p.pos === pos);
            if (list.length === 0) return null;
            return (
              <section className="media-sec" key={pos} aria-label={POS_LABEL[pos]}>
                <SectionHead title={POS_LABEL[pos]} aside={<span className="muted small">{list.length}명</span>} />
                <ul className="squad-grid">
                  {list.map(p => (
                    <li key={p.number}>
                      <SiteLink className="player-card" to={sitePaths.player(p.number)} aria-label={`${p.name} 선수 페이지`}>
                        <Portrait player={p} />
                        <strong>{p.name}</strong>
                        <small><span>#{p.number}</span>{p.goals > 0 && <em>{p.goals}골</em>}</small>
                      </SiteLink>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })
        )}
      </main>
    </>
  );
}

/** One player's own page. Photo and signature are placeholders until they are added. */
export function PlayerPage({ data, loading, number }: Props & { number: string }) {
  const squad = data?.squad ?? [];
  const i = squad.findIndex(p => p.number === number);
  const p: PublicPlayer | undefined = squad[i];
  const year = data?.record?.year;

  if (loading) {
    return (
      <main className="site-main" aria-busy="true" aria-label="선수 정보를 불러오는 중">
        <div className="player-hero" aria-hidden><i className="sk sk-portrait" /><div className="sk-stack"><i className="sk sk-line w30" /><i className="sk sk-line w60 tall" /><i className="sk sk-line w45" /></div></div>
      </main>
    );
  }
  if (!p) {
    return (
      <main className="site-main">
        <Notice>{data?.squad ? '이 선수를 찾을 수 없어요.' : '선수단 정보는 아직 공개되지 않았어요.'}</Notice>
        <SiteLink className="btn ghost sm back-link" to={sitePaths.squad}><IconBack width={16} height={16} /> 선수단으로</SiteLink>
      </main>
    );
  }
  const prev = squad[i - 1];
  const next = squad[i + 1];
  return (
    <main className="site-main player-page">
      <SiteLink className="back-link" to={sitePaths.squad}><IconBack width={16} height={16} /> 선수단</SiteLink>

      <section className="player-hero" aria-label={`${p.name} 선수`}>
        <Portrait player={p} large />
        <div className="player-id">
          <small>{POS_LABEL[p.pos]} · {p.pos}</small>
          <h1>{p.name}</h1>
          <span className="player-no">#{p.number}</span>
          {p.signature
            ? <div className="signature has-img"><img src={p.signature} alt={`${p.name} 싸인`} decoding="async" /></div>
            : <div className="signature" role="img" aria-label="싸인 (준비 중)"><span aria-hidden>SIGN</span></div>}
        </div>
      </section>

      <section className="media-sec" aria-label="올해 기록">
        <SectionHead title={year ? `${year} SEASON` : 'SEASON'} />
        <ul className="hero-stats player-stats">
          <li><small>득점</small><b>{p.goals}<i>골</i></b></li>
          <li><small>득점 경기</small><b>{p.log.length}<i>경기</i></b></li>
          <li><small>경기당 득점</small><b>{p.log.length ? (p.goals / p.log.length).toFixed(1) : '0.0'}</b></li>
        </ul>
      </section>

      <section className="media-sec" aria-label="득점 기록">
        <SectionHead title="GOALS" />
        <div className="card">
          {p.log.length === 0 ? <p className="muted small">올해 아직 득점 기록이 없어요.</p> : (
            <ul className="result-list pub-results">
              {p.log.map((l, k) => {
                const o = outcome(l.ourScore, l.oppScore);
                return (
                  <li key={k}>
                    <div className="pub-row">
                      <span className={`res-badge ${o}`}>{WORD[o]}</span>
                      <span className="res-main"><strong>vs {l.opponent}</strong><small className="muted">{formatStamp(l.kickoff).slice(0, 13)} · {l.ourScore}:{l.oppScore}</small></span>
                      <span className="score win goal-chip">{l.goals}골</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      <nav className="player-nav" aria-label="다른 선수">
        {prev ? <SiteLink to={sitePaths.player(prev.number)} rel="prev"><IconBack width={16} height={16} /> #{prev.number} {prev.name}</SiteLink> : <span />}
        {next ? <SiteLink to={sitePaths.player(next.number)} rel="next">#{next.number} {next.name} <IconChevronRight width={16} height={16} /></SiteLink> : <span />}
      </nav>
    </main>
  );
}
