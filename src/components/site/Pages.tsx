import { formatStamp } from '../../lib/matches';
import { sitePaths } from '../../lib/sitePath';
import type { PublicOverview } from '../../types';
import { IconChevronRight, IconMapPin } from '../Icons';
import { InstagramSection, YoutubeSection } from '../home/Media';
import { Notice, PageHead, ResultList, RowsSkeleton, SectionHead, SiteLink } from './Chrome';

interface Props { data: PublicOverview | null; loading: boolean }

/** Home: the latest results and the top scorers; everything else is one tab away. */
export function HomeSections({ data, loading }: Props) {
  const scorers = data?.scorers ?? [];
  const rec = data?.record;
  const listed = scorers.reduce((a, p) => a + p.goals, 0);
  const top = scorers.slice(0, 5);
  if (loading) return <RowsSkeleton rows={5} label="경기 결과를 불러오는 중" />;
  if (!data?.enabled) return null;
  return (
    <>
      <section className="media-sec" id="match" aria-label="최근 경기">
        <SectionHead title="RECENT RESULTS" aside={<SiteLink className="media-more" to={sitePaths.schedule}>일정·결과 전체 <IconChevronRight width={14} height={14} /></SiteLink>} />
        <div className="card">
          {(data.results?.length ?? 0) === 0 ? <p className="muted small">아직 끝난 경기가 없어요.</p> : <ResultList results={data.results!} limit={5} />}
        </div>
      </section>

      {top.length > 0 && (
        <section className="media-sec" id="scorers" aria-label="선수단 득점 현황">
          <SectionHead title="TOP SCORERS" aside={<SiteLink className="media-more" to={data.squad ? sitePaths.squad : sitePaths.home}>{data.squad ? '선수단 전체' : `${rec?.year ?? ''} 시즌`} {data.squad && <IconChevronRight width={14} height={14} />}</SiteLink>} />
          <div className="card scorer-card">
            <ol className="scorer-list">
              {top.map((p, i) => (
                <li key={`${p.number}-${p.name}`} className={i === 0 ? 'first' : ''}>
                  <span className="sc-rank">{i + 1}</span>
                  <span className="sc-who">{data.squad ? <SiteLink to={sitePaths.player(p.number)}><b>{p.name}</b></SiteLink> : <b>{p.name}</b>}<small>#{p.number}</small></span>
                  <span className="sc-bar" aria-hidden><i style={{ width: `${Math.max(6, (p.goals / top[0].goals) * 100)}%` }} /></span>
                  <strong className="sc-goals">{p.goals}<small>골</small></strong>
                </li>
              ))}
            </ol>
            {rec && <p className="sc-note">팀 득점 {rec.goalsFor}골 중 득점자가 확인된 {listed}골 기준이에요.</p>}
          </div>
        </section>
      )}
    </>
  );
}

/** 일정·결과: what is coming up and every finished match of the season. */
export function SchedulePage({ data, loading }: Props) {
  const rec = data?.record;
  const next = data?.upcoming ?? [];
  const diff = rec ? rec.goalsFor - rec.goalsAgainst : 0;
  return (
    <>
      <PageHead label="SCHEDULE & RESULTS" title="일정 · 결과">
        {rec && rec.games > 0 && <p className="page-sub">{rec.year} 시즌 {rec.games}경기 · {rec.wins}승 {rec.draws}무 {rec.losses}패 · 득점 {rec.goalsFor} 실점 {rec.goalsAgainst} ({diff > 0 ? `+${diff}` : diff})</p>}
      </PageHead>
      <main className="site-main">
        {loading ? <RowsSkeleton label="일정과 결과를 불러오는 중" /> : !data?.enabled ? <Notice>지금은 공개 정보를 보여주지 않아요.</Notice> : (
          <>
            <section className="media-sec" id="upcoming" aria-label="다가오는 경기">
              <SectionHead title="UPCOMING" />
              {next.length === 0 ? <Notice>다음 경기 일정이 정해지면 이곳에 알려드려요.</Notice> : (
                <ul className="fixture-list">
                  {next.map((m, i) => (
                    <li key={i} className="card">
                      <span className="fx-date">{formatStamp(m.kickoff).slice(0, 13)}<small>{formatStamp(m.kickoff).slice(14)}</small></span>
                      <span className="fx-main"><strong>vs {m.opponent}</strong>{m.venue && <small className="muted"><IconMapPin width={13} height={13} /> {m.venue}</small>}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="media-sec" id="results" aria-label="경기 결과">
              <SectionHead title="RESULTS" aside={rec ? <span className="muted small">{rec.year} 시즌 이후 {data.results?.length ?? 0}경기</span> : undefined} />
              <div className="card">
                {(data.results?.length ?? 0) === 0 ? <p className="muted small">아직 끝난 경기가 없어요.</p> : <ResultList results={data.results!} />}
              </div>
            </section>
          </>
        )}
      </main>
    </>
  );
}

/** 미디어: the club's YouTube and Instagram. */
export function MediaPage({ data, loading }: Props) {
  return (
    <>
      <PageHead label="MEDIA" title="영상 · 사진" />
      <main className="site-main">
        {data && !data.enabled && <Notice>지금은 공개 정보를 보여주지 않아요.</Notice>}
        <YoutubeSection handle={data?.social?.youtube.handle ?? ''} loading={loading} />
        <InstagramSection handle={data?.social?.instagram.handle ?? ''} posts={data?.social?.instagram.posts ?? []} loading={loading} />
      </main>
    </>
  );
}
