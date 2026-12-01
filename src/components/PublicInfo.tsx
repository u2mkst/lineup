import { useEffect, useState } from 'react';
import { useAuth } from '../lib/auth';
import { fetchPublicOverview } from '../lib/cloud';
import { formatStamp } from '../lib/matches';
import { OUTCOME_LABEL, type Outcome } from '../lib/dashboard';
import { socialLinks } from '../lib/social';
import { cloudEnabled } from '../lib/supabase';
import type { PublicOverview } from '../types';
import { InstagramSection, YoutubeSection } from './home/Media';
import { IconExternal, IconInstagram, IconLogo, IconMapPin, IconYoutube } from './Icons';

/** True for /info: the club homepage, also reachable by members. (Signed-out visitors get it at / too.) */
export const isInfoPath = (pathname = location.pathname) => /^\/info\/?$/.test(pathname);

const CLUB = 'YEONMU FC';
const outcome = (us: number, opp: number): Outcome => (us > opp ? 'win' : us < opp ? 'lose' : 'draw');
const WORD: Record<Outcome, string> = { win: 'WIN', draw: 'DRAW', lose: 'LOSE' };
const PLAYER_PERKS = ['일정 확인과 참석 투표', '내 득점·POTM 기록', '선수단과 경기별 상세 기록', '라인업·전술 보드', '팀 게시판'];

const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
const initials = (name: string) => name.replace(/\s+/g, '').slice(0, 2);

/**
 * The club's public homepage. Only what the club is happy to show anyone. Player names appear only in the scorer table,
 * which the admin switches on; attendance, tactics, members, notes and ratings are never returned by the database
 * function behind it. Players enter the members-only part through the button.
 */
export function PublicInfo() {
  const user = useAuth(s => s.user);
  const member = useAuth(s => s.member);
  const [data, setData] = useState<PublicOverview | null>(null);
  const [failed, setFailed] = useState(false);

  const load = () => {
    setFailed(false);
    fetchPublicOverview().then(setData).catch(() => setFailed(true));
  };
  useEffect(() => { if (cloudEnabled) load(); }, []);
  const name = data?.name || CLUB;
  useEffect(() => { document.title = `${name} 공식 홈페이지`; }, [name]);

  const rec = data?.record;
  const winRate = rec && rec.games ? Math.round((rec.wins / rec.games) * 100) : 0;
  const diff = rec ? rec.goalsFor - rec.goalsAgainst : 0;
  const isMember = !!user && !!member;
  const last = data?.results?.[0];
  const lastOutcome = last ? outcome(last.ourScore, last.oppScore) : null;
  const next = data?.upcoming?.[0];
  const scorers = data?.scorers ?? [];
  const listed = scorers.reduce((a, p) => a + p.goals, 0);
  const links = socialLinks({}, { instagram: data?.social?.instagram.handle, youtube: data?.social?.youtube.handle });

  // until the server has answered, show placeholders in the shape of the content instead of a spinner or empty gaps
  const loading = cloudEnabled && !data && !failed;

  const enter = isMember
    ? <a className="btn primary" href="/#/">선수 전용 앱 열기</a>
    : <a className="btn primary" href="/#/login">선수 전용 입장</a>;

  return (
    <div className="site">
      <header className="site-nav">
        <div className="site-nav-in">
          <a className="site-brand" href="/info" aria-label={`${name} 홈`}><IconLogo width={30} height={38} /><b>{name}</b></a>
          <nav className="site-menu" aria-label="홈페이지 메뉴">
            <button type="button" onClick={() => jump('match')}>MATCH</button>
            {scorers.length > 0 && <button type="button" onClick={() => jump('scorers')}>SCORERS</button>}
            <button type="button" onClick={() => jump('media')}>MEDIA</button>
            <button type="button" onClick={() => jump('instagram')}>INSTAGRAM</button>
          </nav>
          {enter}
        </div>
      </header>

      <section className="site-hero" aria-label="매치 센터">
        <div className="site-hero-in">
          <div className="hero-intro">
            <small>{rec ? `${rec.year} SEASON` : 'OFFICIAL SITE'}</small>
            <h1>{name}</h1>
            {loading ? <div className="sk-stack" aria-hidden><i className="sk sk-line w80" /><i className="sk sk-line w55" /></div> : data?.intro && <p>{data.intro}</p>}
          </div>

          <div className="hero-side">
            {loading && (
              <div className="board dark-sk" aria-hidden>
                <div className="board-label"><i className="sk sk-line w30" /></div>
                <div className="board-score"><i className="sk sk-block" /><i className="sk sk-num" /><i className="sk sk-block" /></div>
                <div className="board-meta"><i className="sk sk-line w55 center" /></div>
              </div>
            )}
            {last && lastOutcome && (
              <div className="board" aria-label="지난 경기">
                <div className="board-label"><span>LAST MATCH</span><em className={`tag ${lastOutcome}`}>{WORD[lastOutcome]}</em></div>
                <div className="board-score">
                  <div className="board-team"><IconLogo width={44} height={56} /><b>{name}</b></div>
                  <div className="board-num"><span>{last.ourScore}</span><i>:</i><span>{last.oppScore}</span></div>
                  <div className="board-team"><span className="board-opp" aria-hidden>{initials(last.opponent)}</span><b>{last.opponent}</b></div>
                </div>
                <div className="board-meta">{formatStamp(last.kickoff).slice(0, 13)}{last.venue ? ` · ${last.venue}` : ''}</div>
              </div>
            )}

            <div className="next-panel" aria-label="다음 경기">
              <div className="next-label">NEXT MATCH</div>
              {loading ? <div className="sk-stack" aria-hidden><i className="sk sk-line w60" /><i className="sk sk-line w45" /></div> : next ? (
                <>
                  <strong>vs {next.opponent}</strong>
                  <span>{formatStamp(next.kickoff)}</span>
                  {next.venue && <small><IconMapPin width={13} height={13} /> {next.venue}</small>}
                </>
              ) : <span className="next-none">다음 경기 일정이 정해지면 이곳에 알려드려요.</span>}
            </div>
          </div>

          {loading && (
            <ul className="hero-stats" aria-hidden>
              {Array.from({ length: 6 }, (_, i) => <li key={i}><i className="sk sk-line w40" /><i className="sk sk-line w70 tall" /></li>)}
            </ul>
          )}
          {rec && rec.games > 0 && (
            <ul className="hero-stats" aria-label={`${rec.year} 시즌 전적`}>
              <li><small>경기</small><b>{rec.games}</b></li>
              <li><small>전적</small><b><em className="w">{rec.wins}승</em> <em>{rec.draws}무</em> <em className="l">{rec.losses}패</em></b></li>
              <li><small>득점</small><b>{rec.goalsFor}</b></li>
              <li><small>실점</small><b>{rec.goalsAgainst}</b></li>
              <li><small>득실차</small><b>{diff > 0 ? `+${diff}` : diff}</b></li>
              <li><small>승률</small><b>{winRate}<i>%</i></b></li>
            </ul>
          )}
        </div>
      </section>

      <main className="site-main">
        {!cloudEnabled && <p className="muted small">서버에 연결돼 있지 않아요.</p>}
        {loading && (
          <section className="media-sec" aria-busy="true" aria-label="경기 결과를 불러오는 중">
            <div className="media-head"><h2>MATCH RESULTS</h2></div>
            <div className="card">
              <ul className="result-list pub-results" aria-hidden>
                {Array.from({ length: 5 }, (_, i) => (
                  <li key={i}><div className="pub-row"><i className="sk sk-circle" /><span className="sk-stack"><i className="sk sk-line w55" /><i className="sk sk-line w40" /></span><i className="sk sk-score" /></div></li>
                ))}
              </ul>
            </div>
          </section>
        )}
        {failed && (
          <section className="card">
            <p>정보를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.</p>
            <button className="btn sm" onClick={load}>다시 시도</button>
          </section>
        )}
        {data && !data.enabled && <section className="card"><p className="muted">지금은 공개 정보를 보여주지 않아요.</p></section>}

        {data?.enabled && (
          <section className="media-sec" id="match" aria-label="경기 결과">
            <div className="media-head"><h2>MATCH RESULTS</h2>{rec && <span className="muted small">{rec.year} 시즌</span>}</div>
            <div className="card">
              {(data.results?.length ?? 0) === 0 ? <p className="muted small">아직 끝난 경기가 없어요.</p> : (
                <ul className="result-list pub-results">
                  {data.results!.map((m, i) => {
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
              )}
            </div>
          </section>
        )}

        {data?.enabled && scorers.length > 0 && (
          <section className="media-sec" id="scorers" aria-label="선수단 득점 현황">
            <div className="media-head"><h2>TOP SCORERS</h2><span className="muted small">{rec ? `${rec.year} 시즌 ` : ''}선수단 득점 현황</span></div>
            <div className="card scorer-card">
              <ol className="scorer-list">
                {scorers.map((p, i) => (
                  <li key={`${p.number}-${p.name}`} className={i === 0 ? 'first' : ''}>
                    <span className="sc-rank">{i + 1}</span>
                    <span className="sc-who"><b>{p.name}</b><small>#{p.number}</small></span>
                    <span className="sc-bar" aria-hidden><i style={{ width: `${Math.max(6, (p.goals / scorers[0].goals) * 100)}%` }} /></span>
                    <strong className="sc-goals">{p.goals}<small>골</small></strong>
                  </li>
                ))}
              </ol>
              {rec && (
                <p className="sc-note">팀 득점 {rec.goalsFor}골 중 득점자가 확인된 {listed}골 기준이에요.</p>
              )}
            </div>
          </section>
        )}

        <YoutubeSection handle={data?.social?.youtube.handle ?? ''} loading={loading} />
        <InstagramSection handle={data?.social?.instagram.handle ?? ''} posts={data?.social?.instagram.posts ?? []} loading={loading} />

        <section className="players-band" aria-label="선수 전용">
          <div>
            <small>PLAYERS ONLY</small>
            <h2>선수 전용 공간</h2>
            <p>{name} 선수들만 쓸 수 있어요. 감독님께 받은 개인 코드로 가입해요.</p>
            <ul className="pub-perks">{PLAYER_PERKS.map(t => <li key={t}>{t}</li>)}</ul>
          </div>
          {enter}
        </section>
      </main>

      <footer className="site-foot">
        <div className="site-foot-in">
          <div className="site-brand"><IconLogo width={30} height={38} /><b>{name}</b></div>
          <div className="foot-links">
            <a href={links.instagram.url} target="_blank" rel="noopener noreferrer"><IconInstagram width={18} height={18} /> Instagram <IconExternal width={12} height={12} /></a>
            <a href={links.youtube.url} target="_blank" rel="noopener noreferrer"><IconYoutube width={18} height={18} /> YouTube <IconExternal width={12} height={12} /></a>
          </div>
          <small>선수 기록·참석 투표·전술 등 팀원 전용 정보는 로그인한 선수에게만 보여요.</small>
        </div>
      </footer>
    </div>
  );
}
