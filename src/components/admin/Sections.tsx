import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../lib/auth';
import { deleteMatch, fetchAttendance, fetchMembers, fetchPlayerCodes, fetchPublicSettings, reissuePlayerCode, savePublicSettings, type PublicSettings } from '../../lib/cloud';
import { MAX_POSTS, parseInstagramPosts } from '../../lib/instagramPosts';
import { fetchPlayerMedia, removePlayerImage, uploadPlayerImage } from '../../lib/media';
import { mediaThumbPath, mediaUrl, type MediaKind, type PlayerMedia } from '../../lib/mediaPaths';
import { playerLink, playerMessage } from '../../lib/pending';
import { adminTodos, needsRecord, nextEvent, type AdminSection } from '../../lib/adminTodos';
import { KIND_COLOR, KIND_LABEL, formatStamp } from '../../lib/matches';
import { useRatings } from '../../lib/ratingsStore';
import { useStore } from '../../lib/store';
import { useTeamData } from '../../lib/teamData';
import { toast } from '../../lib/toast';
import { useAsync } from '../../lib/useAsync';
import type { Attend, Match, MatchStat } from '../../types';
import { AddPlayersSheet } from '../AddPlayers';
import { AdminRosterBody } from '../AdminRoster';
import { IconPlus } from '../Icons';
import { RatingsBody } from '../RatingsSheet';
import { EventForm } from '../team/EventForm';
import { BulkResults } from '../team/BulkResults';
import { RecordForm } from '../team/RecordForm';
import { BulkMatchesSheet } from './BulkMatches';
import { JoinCodeCard, MembersCard, TeamNameCard } from '../team/Admin';
import { Empty, Loading } from '../ui';

const goTo = (s: AdminSection) => { location.hash = s === 'overview' ? '#/' : `#/${s}`; };

function Heading({ title, sub, right }: { title: string; sub?: string; right?: React.ReactNode }) {
  return (
    <div className="adm-head">
      <div><h2>{title}</h2>{sub && <p className="muted small">{sub}</p>}</div>
      {right}
    </div>
  );
}

/** Numbers at a glance, what needs doing, and the invite code. */
export function OverviewSection() {
  const roster = useStore(s => s.roster);
  const teamName = useAuth(s => s.teamName);
  const { matches, loaded, load } = useTeamData();
  const ratings = useRatings();
  const members = useAsync(fetchMembers, []);
  const codes = useAsync(fetchPlayerCodes, []);
  const next = useMemo(() => nextEvent(matches), [matches]);
  const votes = useAsync(() => (next ? fetchAttendance(next.id) : Promise.resolve(null as Record<string, Attend> | null)), [next?.id]);
  useEffect(() => { void load(); ratings.load().catch(() => undefined); }, [load]); // eslint-disable-line react-hooks/exhaustive-deps

  const ready = loaded && !!members.data && ratings.loaded && !!codes.data;
  const unjoined = useMemo(() => {
    if (!codes.data || !members.data) return null;
    const linked = new Set(members.data.map(m => m.playerId).filter(Boolean));
    return roster.filter(p => !codes.data![p.id]?.claimed && !linked.has(p.id)).length;
  }, [codes.data, members.data, roster]);
  const todos = useMemo(() => adminTodos({
    members: members.data ?? [], roster, matches,
    rated: ratings.loaded ? new Set(Object.keys(ratings.data)) : null,
    nextVotes: votes.data ?? null, unjoined,
  }), [members.data, roster, matches, ratings.loaded, ratings.data, votes.data, unjoined]);
  const upcoming = matches.filter(m => m.status === 'scheduled' && new Date(m.kickoff).getTime() >= Date.now()).length;
  const admins = (members.data ?? []).filter(m => m.role === 'admin').length;

  return (
    <>
      <Heading title="개요" sub={`${teamName} 운영 현황`} />
      <div className="adm-tiles">
        <button className="adm-tile" onClick={() => goTo('members')}><small>팀원</small><b>{members.data?.length ?? '–'}</b><span>관리자 {admins}</span></button>
        <button className="adm-tile" onClick={() => goTo('players')}><small>선수</small><b>{roster.length}</b><span>부상 {roster.filter(p => p.out).length}</span></button>
        <button className="adm-tile" onClick={() => goTo('events')}><small>예정 일정</small><b>{loaded ? upcoming : '–'}</b><span>전체 {matches.length}</span></button>
        <button className="adm-tile" onClick={() => goTo('ratings')}><small>능력치 평가</small><b>{ratings.loaded ? Object.keys(ratings.data).length : '–'}<i>/{roster.length}</i></b><span>비공개</span></button>
      </div>

      <section className="card">
        <div className="card-title"><h3>할 일</h3></div>
        {!ready ? <Loading /> : todos.length === 0 ? <p className="muted small" role="status">지금 챙길 일이 없어요. 👍</p> : (
          <ul className="todo-list">
            {todos.map(t => (
              <li key={t.id}>
                <button onClick={() => goTo(t.section)}><b>{t.count}</b><span>{t.text}</span><i aria-hidden>›</i></button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <JoinCodeCard />
    </>
  );
}

export function MembersSection() {
  return (
    <>
      <Heading title="팀원·권한" sub="누가 들어와 있는지, 관리자 권한과 선수 프로필 연결을 관리해요" />
      <MembersCard />
    </>
  );
}

export function PlayersSection() {
  const [adding, setAdding] = useState<'one' | 'many' | null>(null);
  return (
    <>
      <Heading title="선수 관리" sub="등번호·포지션·부상·출생연도, 번호 교체, 선수 삭제"
        right={<div className="btn-row"><button className="btn sm" onClick={() => setAdding('many')}>여러 명 한꺼번에</button><button className="btn sm primary" onClick={() => setAdding('one')}><IconPlus width={15} height={15} /> 선수 추가</button></div>} />
      <section className="card adm-wide"><AdminRosterBody /></section>
      {adding && <AddPlayersSheet start={adding} onClose={() => setAdding(null)} />}
    </>
  );
}

export function CodesSection() {
  const roster = useStore(s => s.roster);
  const teamName = useAuth(s => s.teamName);
  const codes = useAsync(fetchPlayerCodes, []);
  const [busy, setBusy] = useState<string | null>(null);
  const rows = useMemo(() => [...roster].sort((a, b) => Number(a.number) - Number(b.number)), [roster]);
  const joined = rows.filter(p => codes.data?.[p.id]?.claimed).length;

  const copy = async (text: string, done: string) => { try { await navigator.clipboard.writeText(text); toast(done); } catch { toast('복사하지 못했어요', 'error'); } };
  const send = async (name: string, code: string) => {
    const text = playerMessage(teamName, name, code);
    try {
      if (navigator.share) await navigator.share({ text });
      else await copy(text, `${name} 선수에게 보낼 안내를 복사했어요`);
    } catch (e) { if ((e as DOMException).name !== 'AbortError') toast('공유하지 못했어요', 'error'); }
  };
  const reissue = async (id: string, name: string, claimed: boolean) => {
    const msg = claimed ? `${name} 선수는 이미 가입했어요. 새 코드를 만들면 그 코드로 비밀번호를 다시 정할 수 있어요. 발급할까요?` : `${name} 선수의 코드를 새로 만들까요? 이전 코드는 쓸 수 없게 돼요.`;
    if (!confirm(msg)) return;
    setBusy(id);
    try { await reissuePlayerCode(id); await codes.reload(); toast('새 코드를 만들었어요'); } catch (e) { toast((e as Error).message, 'error'); } finally { setBusy(null); }
  };

  return (
    <>
      <Heading title="선수 코드" sub="선수마다 개인 코드가 있어요. 코드를 입력하고 아이디·비밀번호를 정하면 그 선수로 가입돼요"
        right={codes.data && <span className="adm-score">가입 {joined}/{rows.length}</span>} />
      <p className="warn" role="note">코드는 <b>해당 선수에게만</b> 따로 보내세요. 단체방에 올리면 다른 사람이 그 선수 대신 가입할 수 있어요. 가입 후에는 이 기기에서 자동으로 로그인 상태가 유지돼요.</p>
      {codes.loading && !codes.data && <Loading />}
      {codes.error && !codes.data && <Empty title="코드를 불러오지 못했어요" action={<button className="btn sm" onClick={() => void codes.reload()}>다시 시도</button>} />}
      {rows.length === 0 && <Empty title="선수가 없어요" hint="선수 관리에서 먼저 선수를 추가해 주세요." />}
      <ul className="code-list">
        {codes.data && rows.map(p => {
          const c = codes.data![p.id];
          const state = !c ? '코드 없음' : c.claimed && c.used ? `가입 완료${c.username ? ` · ${c.username}` : ''}` : c.claimed ? '비밀번호 재설정 대기' : '미가입';
          const usable = c && !c.used;
          return (
            <li key={p.id} className="card code-row">
              <div className="code-who"><b>{p.number}</b><strong>{p.name}</strong><em className={`code-state${c?.claimed && c.used ? ' done' : ''}`}>{state}</em></div>
              {usable ? <output className="code-val" aria-label={`${p.name} 코드`}>{c.code}</output> : <span className="muted small code-val none">{c ? '사용 완료' : '–'}</span>}
              <div className="btn-row">
                {usable && <button className="btn sm primary" onClick={() => void send(p.name, c.code)}>보내기</button>}
                {usable && <button className="btn sm ghost" onClick={() => void copy(c.code, '코드를 복사했어요')}>코드 복사</button>}
                {usable && <button className="btn sm ghost" onClick={() => void copy(playerLink(c.code), '가입 링크를 복사했어요')}>링크 복사</button>}
                <button className="btn sm ghost" disabled={busy === p.id} onClick={() => void reissue(p.id, p.name, !!c?.claimed)}>{c?.claimed ? '비밀번호 재설정 코드' : c ? '새 코드' : '코드 만들기'}</button>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** 선수 사진·싸인: pick a file, it is shrunk in the browser and shown on the squad page when the squad is public. */
export function PhotosSection() {
  const roster = useStore(s => s.roster);
  const media = useAsync(fetchPlayerMedia, []);
  const [busy, setBusy] = useState<string | null>(null);
  const rows = useMemo(() => [...roster].sort((a, b) => Number(a.number) - Number(b.number)), [roster]);
  const cur = (id: string): PlayerMedia => media.data?.[id] ?? { photo: null, signature: null };
  const withPhoto = rows.filter(p => cur(p.id).photo).length;
  const withSign = rows.filter(p => cur(p.id).signature).length;

  const patch = (id: string, kind: MediaKind, path: string | null) =>
    media.setData({ ...(media.data ?? {}), [id]: { ...cur(id), [kind]: path } });

  const pick = async (id: string, name: string, kind: MediaKind, file: File | undefined) => {
    if (!file) return;
    setBusy(`${id}:${kind}`);
    try {
      patch(id, kind, await uploadPlayerImage(id, kind, file, cur(id)[kind]));
      toast(`${name} 선수 ${kind === 'photo' ? '사진' : '싸인'}을 저장했어요`);
    } catch (e) { toast((e as Error).message, 'error'); } finally { setBusy(null); }
  };
  const remove = async (id: string, name: string, kind: MediaKind) => {
    const path = cur(id)[kind];
    if (!path || !confirm(`${name} 선수 ${kind === 'photo' ? '사진' : '싸인'}을 지울까요?`)) return;
    setBusy(`${id}:${kind}`);
    try { await removePlayerImage(id, kind, path); patch(id, kind, null); toast('지웠어요'); } catch (e) { toast((e as Error).message, 'error'); } finally { setBusy(null); }
  };

  return (
    <>
      <Heading title="선수 사진·싸인" sub="홈페이지 선수단 탭과 선수 개인 페이지에 나와요"
        right={media.data && <span className="adm-score">사진 {withPhoto}/{rows.length} · 싸인 {withSign}/{rows.length}</span>} />
      <p className="hint">사진은 얼굴이 잘 보이는 세로 사진이 좋아요(4:5로 가운데를 잘라 줄여서 저장해요). 싸인은 흰 종이에 쓴 것을 찍어 올리면 돼요. 학생 사진이 나가니 선수·학부모 동의를 받은 뒤 올려 주세요. 홈페이지에는 구단 설정에서 "선수단 페이지 공개"를 켰을 때만 보여요.</p>
      {media.loading && !media.data && <Loading />}
      {media.error && !media.data && <Empty title="사진 정보를 불러오지 못했어요" action={<button className="btn sm" onClick={() => void media.reload()}>다시 시도</button>} />}
      {rows.length === 0 && <Empty title="선수가 없어요" hint="선수 관리에서 먼저 선수를 추가해 주세요." />}
      <ul className="photo-list">
        {media.data && rows.map(p => {
          const m = cur(p.id);
          const working = busy?.startsWith(`${p.id}:`) ?? false;
          return (
            <li key={p.id} className="card photo-row">
              <span className="photo-thumb">{m.photo ? <img src={mediaUrl(mediaThumbPath(m.photo))} alt={`${p.name} 사진`} /> : p.number}</span>
              <div className="photo-who"><b>{p.number}</b><strong>{p.name}</strong>
                {m.signature && <img className="photo-sign" src={mediaUrl(m.signature)} alt={`${p.name} 싸인`} />}
              </div>
              <div className="photo-actions">
                <label className="btn sm primary file-btn" aria-disabled={working}>{working && busy === `${p.id}:photo` ? '올리는 중…' : m.photo ? '사진 바꾸기' : '사진 올리기'}
                  <input type="file" accept="image/*" aria-label={`${p.name} 사진 파일`} disabled={working} onChange={e => { void pick(p.id, p.name, 'photo', e.target.files?.[0]); e.target.value = ''; }} /></label>
                {m.photo && <button className="btn sm ghost" disabled={working} onClick={() => void remove(p.id, p.name, 'photo')}>사진 삭제</button>}
                <label className="btn sm ghost file-btn" aria-disabled={working}>{working && busy === `${p.id}:signature` ? '올리는 중…' : m.signature ? '싸인 바꾸기' : '싸인 올리기'}
                  <input type="file" accept="image/*" aria-label={`${p.name} 싸인 파일`} disabled={working} onChange={e => { void pick(p.id, p.name, 'signature', e.target.files?.[0]); e.target.value = ''; }} /></label>
                {m.signature && <button className="btn sm ghost" disabled={working} onClick={() => void remove(p.id, p.name, 'signature')}>싸인 삭제</button>}
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}

export function RatingsSection() {
  return (
    <>
      <Heading title="능력치 평가 (비공개)" sub="관리자만 볼 수 있어요. 빠른 선발이 이 점수를 써요" />
      <section className="card adm-wide"><RatingsBody /></section>
    </>
  );
}

type Filter = 'all' | 'upcoming' | 'record' | 'done' | 'cancelled';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: '전체' }, { id: 'upcoming', label: '예정' }, { id: 'record', label: '기록 필요' }, { id: 'done', label: '종료' }, { id: 'cancelled', label: '취소' },
];

export function EventsSection() {
  const roster = useStore(s => s.roster);
  const { matches, stats, loaded, error, load } = useTeamData();
  const [filter, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState<Match | 'new' | null>(null);
  const [recording, setRecording] = useState<{ match: Match; votes: Record<string, Attend> } | null>(null);
  const [bulk, setBulk] = useState(false);
  useEffect(() => { void load(); }, [load]);

  const owing = useMemo(() => new Set(needsRecord(matches).map(m => m.id)), [matches]);
  const rows = useMemo(() => matches
    .filter(m => filter === 'all' || (filter === 'upcoming' && m.status === 'scheduled' && !owing.has(m.id) && new Date(m.kickoff).getTime() >= Date.now())
      || (filter === 'record' && owing.has(m.id)) || (filter === 'done' && m.status === 'finished') || (filter === 'cancelled' && m.status === 'cancelled'))
    .sort((a, b) => b.kickoff.localeCompare(a.kickoff)), [matches, filter, owing]);

  const record = async (m: Match) => {
    const votes = await fetchAttendance(m.id).catch(() => ({} as Record<string, Attend>));
    setRecording({ match: m, votes });
  };
  const remove = async (m: Match) => {
    if (!confirm(`"${m.title}" 일정을 삭제할까요? 참석 투표와 경기 기록도 함께 지워져요.`)) return;
    try { await deleteMatch(m.id); toast('일정을 삭제했어요'); void load(); } catch (e) { toast((e as Error).message, 'error'); }
  };

  return (
    <>
      <Heading title="일정·경기 기록" sub="일정 등록·수정, 경기 결과와 득점 기록 입력"
        right={<div className="btn-row"><button className="btn sm" onClick={() => setBulk(true)}>지난 경기 일괄 입력</button><button className="btn sm primary" onClick={() => setEditing('new')}><IconPlus width={15} height={15} /> 새 일정</button></div>} />
      <div className="chips" role="radiogroup" aria-label="보기">
        {FILTERS.map(f => (
          <button key={f.id} type="button" role="radio" aria-checked={filter === f.id} className={`chip${filter === f.id ? ' on' : ''}`} onClick={() => setFilter(f.id)}>
            {f.label}{f.id === 'record' && owing.size > 0 ? ` ${owing.size}` : ''}
          </button>
        ))}
      </div>
      {!loaded && !error && <Loading />}
      {error && !loaded && <Empty title="일정을 불러오지 못했어요" action={<button className="btn sm" onClick={() => void load()}>다시 시도</button>} />}
      {loaded && rows.length === 0 && <Empty title="해당하는 일정이 없어요" />}
      <div className="adm-events">
        {rows.map(m => (
          <article key={m.id} className="adm-event card">
            <div className="adm-ev-main">
              <em className="kind" style={{ background: KIND_COLOR[m.kind] }}>{KIND_LABEL[m.kind]}</em>
              {m.status === 'cancelled' && <em className="kind off">취소됨</em>}
              {m.status === 'finished' && <em className="kind done">종료</em>}
              {owing.has(m.id) && <em className="kind warnk">기록 필요</em>}
              <strong>{m.title}</strong>
              <span className="muted small">{formatStamp(m.kickoff)}{m.venue ? ` · ${m.venue}` : ''}</span>
              {m.status === 'finished' && m.ourScore != null && <span className="adm-score">{m.ourScore} : {m.oppScore}</span>}
            </div>
            <div className="btn-row">
              {m.kind === 'match' && m.status !== 'cancelled' && <button className={`btn sm${owing.has(m.id) ? ' primary' : ''}`} onClick={() => void record(m)}>{m.status === 'finished' ? '기록 수정' : '기록 입력'}</button>}
              <button className="btn sm ghost" onClick={() => setEditing(m)}>수정</button>
              <a className="btn sm ghost" href={`/#/m/${encodeURIComponent(m.id)}`}>앱에서 보기</a>
              <button className="btn sm ghost danger" onClick={() => void remove(m)}>삭제</button>
            </div>
          </article>
        ))}
      </div>
      <BulkResults />
      {bulk && <BulkMatchesSheet onClose={() => setBulk(false)} onDone={() => void load()} />}
      {editing && (
        <EventForm match={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); void load(); }} onDeleted={() => { setEditing(null); void load(); }} />
      )}
      {recording && (
        <RecordForm match={recording.match} roster={roster} stats={stats.filter((s: MatchStat) => s.matchId === recording.match.id)} votes={recording.votes}
          onClose={() => setRecording(null)} onSaved={() => { setRecording(null); void load(); }} />
      )}
    </>
  );
}

/** The public club homepage: on/off, intro text, and the two switches that let player names appear (scorer table, squad pages). */
function PublicPageCard() {
  const settings = useAsync(fetchPublicSettings, []);
  const [busy, setBusy] = useState(false);
  const [intro, setIntro] = useState<string | null>(null);
  const cur = settings.data;
  const text = intro ?? cur?.intro ?? '';
  const url = `${location.origin}/`;

  const save = async (patch: Partial<PublicSettings>, done: string) => {
    const before = settings.data;
    if (before) settings.setData({ ...before, ...patch }); // flips at once; put back if saving fails
    setBusy(true);
    try { await savePublicSettings(patch); toast(done); } catch (e) { if (before) settings.setData(before); toast((e as Error).message, 'error'); } finally { setBusy(false); }
  };

  return (
    <section className="card">
      <div className="card-title">
        <h3>공개 홈페이지</h3>
        <label className="switch">
          <input type="checkbox" aria-label="공개 홈페이지 사용" checked={cur?.enabled ?? true} disabled={busy || !cur} onChange={e => void save({ enabled: e.target.checked }, e.target.checked ? '공개 홈페이지를 켰어요' : '공개 홈페이지를 껐어요')} />
          <i />
        </label>
      </div>
      <p className="hint">주소를 여는 누구에게나 보이는 팀 홈페이지예요. 선수 전용 기능은 이 페이지의 "선수 전용 입장"으로 로그인한 뒤에만 열려요.</p>
      <p><b className="small">보여주는 것</b> <span className="muted small">팀 이름·엠블럼·소개글, 올해 전적, 다가오는 경기와 경기 결과(스코어·상대·날짜·장소), 유튜브 최신 영상, 인스타그램 최신 게시물</span></p>
      <p><b className="small">보여주지 않는 것</b> <span className="muted small">선수단 득점 현황·선수단 페이지(아래 스위치를 켜기 전까지), 참석 투표, 전술, 팀원, 게시판, 능력치, 일정 메모, 회식·연습 일정</span></p>

      <label className="field"><span>팀 소개글 (400자 이내)</span>
        <textarea className="text-in intro-in" rows={4} maxLength={400} aria-label="팀 소개글" value={text} placeholder="예) 수원연무중학교 축구부 YEONMU FC입니다. 2026 시즌 U13 2부 리그에 참가하고 있어요."
          onChange={e => setIntro(e.target.value)} /></label>
      <div className="btn-row">
        <button className="btn sm primary" disabled={busy || !cur || text.trim() === (cur?.intro ?? '').trim()} onClick={() => void save({ intro: text }, '소개글을 저장했어요').then(() => setIntro(null))}>소개글 저장</button>
      </div>

      <label className="check pub-scorers">
        <input type="checkbox" aria-label="선수단 득점 현황 공개" checked={cur?.scorers ?? false} disabled={busy || !cur} onChange={e => void save({ scorers: e.target.checked }, e.target.checked ? '선수단 득점 현황을 공개해요' : '선수단 득점 현황을 숨겼어요')} />
        <span><b>선수단 득점 현황(선수 이름) 공개</b><br /><small className="muted">켜면 올해 득점한 선수 전원의 이름·등번호·골 수가 홈페이지에서 누구에게나 보여요. 학생 이름이 나가니 선수·학부모 동의 후에 켜세요.</small></span>
      </label>

      <label className="check pub-scorers">
        <input type="checkbox" aria-label="선수단 페이지 공개" checked={cur?.roster ?? false} disabled={busy || !cur} onChange={e => void save({ roster: e.target.checked }, e.target.checked ? '선수단 페이지를 공개해요' : '선수단 페이지를 숨겼어요')} />
        <span><b>선수단 페이지(선수별 개인 페이지) 공개</b><br /><small className="muted">켜면 홈페이지 "선수단" 탭에 선수 전원의 이름·등번호·포지션·올해 득점이 보이고, 선수마다 개인 페이지가 열려요. 학생 이름이 나가니 선수·학부모 동의 후에 켜세요.</small></span>
      </label>

      <div className="btn-row">
        <a className="btn sm primary" href="/info" target="_blank" rel="noopener noreferrer">열어보기</a>
        <button className="btn sm ghost" onClick={async () => { try { await navigator.clipboard.writeText(url); toast('주소를 복사했어요'); } catch { toast('복사하지 못했어요', 'error'); } }}>주소 복사</button>
        <span className="muted small pub-url">{url}</span>
      </div>
    </section>
  );
}

const HANDLE_RE = /^[A-Za-z0-9._-]{1,40}$/;

/** Instagram / YouTube accounts of the club, plus the hand-picked Instagram posts that stand in when the automatic feed cannot be read. */
function ChannelsCard() {
  const settings = useAsync(fetchPublicSettings, []);
  const cur = settings.data;
  const [ig, setIg] = useState<string | null>(null);
  const [yt, setYt] = useState<string | null>(null);
  const [posts, setPosts] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const igVal = ig ?? cur?.instagramHandle ?? '';
  const ytVal = yt ?? cur?.youtubeHandle ?? '';
  const postsVal = posts ?? (cur?.instagramPosts ?? []).map(c => `https://www.instagram.com/p/${c}/`).join('\n');
  const parsed = parseInstagramPosts(postsVal);
  const bad = (v: string) => v.trim() !== '' && !HANDLE_RE.test(v.trim().replace(/^@/, ''));
  const dirty = !!cur && (igVal.trim().replace(/^@/, '') !== cur.instagramHandle || ytVal.trim().replace(/^@/, '') !== cur.youtubeHandle || parsed.codes.join() !== cur.instagramPosts.join());

  const save = async () => {
    if (bad(igVal) || bad(ytVal)) { toast('계정 이름은 영문·숫자·._- 로만 적어 주세요', 'error'); return; }
    setBusy(true);
    try {
      await savePublicSettings({ instagramHandle: igVal, youtubeHandle: ytVal, instagramPosts: parsed.codes });
      settings.setData({ ...cur!, instagramHandle: igVal.trim().replace(/^@/, ''), youtubeHandle: ytVal.trim().replace(/^@/, ''), instagramPosts: parsed.codes });
      setIg(null); setYt(null); setPosts(null);
      toast('공식 채널을 저장했어요');
    } catch (e) { toast((e as Error).message, 'error'); } finally { setBusy(false); }
  };

  return (
    <section className="card">
      <div className="card-title"><h3>공식 채널 (홈페이지)</h3></div>
      <p className="hint">홈페이지 미디어 탭에 유튜브 최신 영상과 인스타그램 최신 게시물 6개가 표시돼요. 둘 다 계정 이름만 정하면 새 글·새 영상이 자동으로 바뀌어요. 아래 게시물 링크는 인스타그램 자동 불러오기가 막혔을 때 대신 보여줄 예비용이에요.</p>
      <label className="field"><span>인스타그램 계정</span>
        <input className="text-in" aria-label="인스타그램 계정" value={igVal} maxLength={31} placeholder="예) suwonyeonmufc_u13" onChange={e => setIg(e.target.value)} /></label>
      <label className="field"><span>유튜브 계정 (@ 뒤의 이름)</span>
        <input className="text-in" aria-label="유튜브 계정" value={ytVal} maxLength={41} placeholder="예) yeonmufc" onChange={e => setYt(e.target.value)} /></label>
      <label className="field"><span>예비 인스타그램 게시물 (링크를 한 줄에 하나, 최대 {MAX_POSTS}개)</span>
        <textarea className="text-in intro-in" rows={5} aria-label="인스타그램 게시물 링크" value={postsVal} spellCheck={false} placeholder={'https://www.instagram.com/p/XXXXXXXXXXX/\nhttps://www.instagram.com/reel/YYYYYYYYYYY/'} onChange={e => setPosts(e.target.value)} /></label>
      <p className="muted small" role="status">
        게시물 {parsed.codes.length}개{parsed.truncated ? ` · ${MAX_POSTS}개까지만 써요(앞에서부터)` : ''}{parsed.rejected.length ? ` · 읽을 수 없는 줄 ${parsed.rejected.length}개(${parsed.rejected.slice(0, 2).join(', ')}${parsed.rejected.length > 2 ? ' …' : ''})` : ''}
      </p>
      <p className="hint">게시물 링크는 인스타그램에서 게시물 오른쪽 위 ⋯ → "링크 복사"로 얻어요. 평소에는 자동으로 불러온 최신 게시물이 보이고, 이 목록은 자동 불러오기가 실패할 때만 쓰여요. 공개해도 괜찮은 게시물만 고르세요(학생 이름·얼굴이 보일 수 있어요).</p>
      <div className="btn-row">
        <button className="btn sm primary" disabled={busy || !dirty} onClick={() => void save()}>채널 저장</button>
        <a className="btn sm ghost" href="/info#media" target="_blank" rel="noopener noreferrer">홈페이지에서 확인</a>
      </div>
    </section>
  );
}

export function SettingsSection() {
  const user = useAuth(s => s.user);
  const signOut = useAuth(s => s.signOut);
  return (
    <>
      <Heading title="구단 설정" />
      <TeamNameCard />
      <JoinCodeCard />
      <PublicPageCard />
      <section className="card">
        <div className="card-title"><h3>설정 마법사</h3></div>
        <p className="hint">구단 이름, 선수 등록, 첫 일정, 팀원 초대를 한 화면씩 차례로 다시 진행해요.</p>
        <a className="btn ghost sm" href="/#/setup">마법사 열기</a>
      </section>
      <ChannelsCard />
      <section className="card">
        <div className="card-title"><h3>내 계정</h3></div>
        <p className="muted small">{user?.email}</p>
        <button className="btn ghost sm" onClick={() => void signOut()}>로그아웃</button>
      </section>
    </>
  );
}
