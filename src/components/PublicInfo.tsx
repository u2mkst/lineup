import { useEffect, useState } from 'react';
import { useAuth } from '../lib/auth';
import { fetchPublicOverview } from '../lib/cloud';
import { formatStamp } from '../lib/matches';
import { OUTCOME_LABEL, type Outcome } from '../lib/dashboard';
import { cloudEnabled } from '../lib/supabase';
import type { PublicOverview } from '../types';
import { IconLogo, IconMapPin } from './Icons';
import { SocialCards } from './team/Dashboard';

/** True for /info: the club homepage, also reachable by members. (Signed-out visitors get it at / too.) */
export const isInfoPath = (pathname = location.pathname) => /^\/info\/?$/.test(pathname);

const outcome = (us: number, opp: number): Outcome => (us > opp ? 'win' : us < opp ? 'lose' : 'draw');

const PLAYER_PERKS = ['일정 확인과 참석 투표', '내 득점·POTM 기록', '선수단과 경기별 상세 기록', '라인업·전술 보드', '팀 게시판'];

/**
 * The club's public homepage. Only what the club is happy to show anyone: no player names unless the admin switched
 * the scorer table on, and never attendance, tactics, members, notes or ratings (the database function behind it
 * does not return them). Players enter the members-only part through the button.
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
  useEffect(() => { document.title = data?.name ? `${data.name} 공식 홈페이지` : '연무 FC'; }, [data?.name]);

  const rec = data?.record;
  const winRate = rec && rec.games ? Math.round((rec.wins / rec.games) * 100) : 0;
  const diff = rec ? rec.goalsFor - rec.goalsAgainst : 0;
  const isMember = !!user && !!member;

  const enter = isMember
    ? <a className="btn primary lg" href="/#/">선수 전용 앱 열기</a>
    : <a className="btn primary lg" href="/#/login">선수 전용 입장</a>;

  return (
    <div className="pub-page">
      <section className="pub-hero">
        <div className="pub-hero-in">
          <IconLogo width={92} height={116} />
          <div className="pub-hero-text">
            <small>{rec ? `${rec.year} SEASON` : 'OFFICIAL SITE'}</small>
            <h1>{data?.name || '연무 FC'}</h1>
            {data?.intro && <p className="pub-intro">{data.intro}</p>}
          </div>
          <div className="pub-cta">{enter}</div>
        </div>
      </section>

      <div className="pub">
        {!cloudEnabled && <p className="muted small">서버에 연결돼 있지 않아요.</p>}
        {cloudEnabled && !data && !failed && <p className="muted small empty-msg" role="status">불러오는 중…</p>}
        {failed && (
          <section className="card">
            <p>정보를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.</p>
            <button className="btn sm" onClick={load}>다시 시도</button>
          </section>
        )}

        {data && !data.enabled && (
          <section className="card"><p className="muted">지금은 공개 정보를 보여주지 않아요.</p></section>
        )}

        {data?.enabled && rec && (
          <>
            <section className="card" aria-label="시즌 전적">
              <div className="card-title"><h3>{rec.year} 시즌</h3></div>
              {rec.games === 0 ? <p className="muted small">아직 끝난 경기가 없어요.</p> : (
                <>
                  <div className="kpi-grid">
                    <div><small>경기</small><b>{rec.games}</b></div>
                    <div><small>승률</small><b>{winRate}<span>%</span></b></div>
                    <div><small>득점</small><b>{rec.goalsFor}</b></div>
                    <div><small>실점</small><b>{rec.goalsAgainst}</b></div>
                  </div>
                  <div className="kpi-foot">
                    <span className="wdl"><b className="win">{rec.wins}승</b> <b className="draw">{rec.draws}무</b> <b className="lose">{rec.losses}패</b></span>
                    <span className="muted small">득실차 {diff > 0 ? `+${diff}` : diff}</span>
                  </div>
                </>
              )}
            </section>

            {(data.upcoming?.length ?? 0) > 0 && (
              <section className="card" aria-label="다가오는 경기">
                <div className="card-title"><h3>다가오는 경기</h3></div>
                <ul className="pub-list">
                  {data.upcoming!.map((m, i) => (
                    <li key={i}>
                      <strong>vs {m.opponent}</strong>
                      <span>{formatStamp(m.kickoff)}</span>
                      {m.venue && <span className="muted small"><IconMapPin width={13} height={13} /> {m.venue}</span>}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="card" aria-label="경기 결과">
              <div className="card-title"><h3>경기 결과</h3></div>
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
            </section>

            {(data.scorers?.length ?? 0) > 0 && (
              <section className="card" aria-label="득점 순위">
                <div className="card-title"><h3>득점 순위</h3></div>
                <ol className="rank-list">
                  {data.scorers!.map((p, i) => (
                    <li key={`${p.number}-${p.name}`} className={i === 0 ? 'top' : ''}>
                      <span className="rk">{i + 1}</span>
                      <span className="pn"><b>{p.number}</b> {p.name}</span>
                      <span className="rbar" aria-hidden><i style={{ width: `${Math.max(8, (p.goals / data.scorers![0].goals) * 100)}%` }} /></span>
                      <strong className="rv">{p.goals}<small>골</small></strong>
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </>
        )}

        <SocialCards />

        <section className="card pub-players" aria-label="선수 전용">
          <div className="card-title"><h3>선수 전용</h3></div>
          <p className="muted small">연무 FC 선수들만 쓸 수 있는 공간이에요. 감독님께 받은 개인 코드로 가입해요.</p>
          <ul className="pub-perks">{PLAYER_PERKS.map(t => <li key={t}>{t}</li>)}</ul>
          {enter}
        </section>

        <footer className="pub-foot">
          <p className="muted small">선수 기록·참석 투표·전술 등 팀원 전용 정보는 로그인한 선수에게만 보여요.</p>
        </footer>
      </div>
    </div>
  );
}
