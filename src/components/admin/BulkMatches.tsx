import { useMemo, useState } from 'react';
import { importable, parsePastMatches } from '../../lib/bulkMatches';
import { importPastMatches } from '../../lib/cloud';
import { useStore } from '../../lib/store';
import { useTeamData } from '../../lib/teamData';
import { toast } from '../../lib/toast';
import { Sheet } from '../Sheet';

const EXAMPLE = `2026-07-16 상현중 10:3 상현레스피아 득점 김태완2 김하민 도움 이유찬
7/23 서초FC 1:0 득점 김태완
7월 30일 18:30 강남 유나이티드 2:2 연무체육공원 / 득점 김하민 #9 / 도움 김태완 / 출전 강예준`;
const TEMPLATE = '날짜\t상대\t점수\t장소\t득점\t도움\t출전\n';

/** Admin: type or paste many played matches at once; they are created as finished, with results and player numbers. */
export function BulkMatchesSheet({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const roster = useStore(s => s.roster);
  const matches = useTeamData(s => s.matches);
  const [text, setText] = useState('');
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [busy, setBusy] = useState(false);
  const [help, setHelp] = useState(false);

  const rows = useMemo(() => parsePastMatches(text, { defaultYear: year, roster, existing: matches }), [text, year, roster, matches]);
  const ok = useMemo(() => importable(rows), [rows]);
  const dup = rows.filter(r => r.duplicate && r.errors.length === 0).length;
  const bad = rows.filter(r => r.errors.length > 0).length;
  const name = (id: string) => roster.find(p => p.id === id)?.name ?? '?';

  const run = async () => {
    setBusy(true);
    try {
      const n = await importPastMatches(ok);
      toast(`${n}경기를 입력했어요`);
      onDone();
      onClose();
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet title="지난 경기 일괄 입력" onClose={onClose}>
      <p className="hint">이미 끝난 경기를 한 줄에 하나씩 적으면 <b>경기 생성 + 결과 입력</b>이 한 번에 끝나요. 엑셀·구글시트에서 복사해 붙여넣어도 돼요.</p>
      <textarea className="text-in bulk-text" rows={9} value={text} aria-label="지난 경기 목록" spellCheck={false} autoFocus
        placeholder={EXAMPLE} onChange={e => setText(e.target.value)} />
      <div className="btn-row">
        <button type="button" className="btn sm ghost" onClick={() => setText(t => (t ? `${t.replace(/\n*$/, '')}\n${EXAMPLE}` : EXAMPLE))}>예시 넣기</button>
        <button type="button" className="btn sm ghost" onClick={async () => { try { await navigator.clipboard.writeText(TEMPLATE); toast('시트 머리글을 복사했어요. 시트 첫 줄에 붙여넣으세요'); } catch { toast('복사하지 못했어요', 'error'); } }}>시트 머리글 복사</button>
        <button type="button" className="btn sm ghost" aria-expanded={help} onClick={() => setHelp(v => !v)}>작성법</button>
        <label className="field-inline small muted">연도 없는 날짜는 <input className="text-in year-in" inputMode="numeric" maxLength={4} value={year} aria-label="기본 연도" onChange={e => setYear(Number(e.target.value.replace(/\D/g, '')) || year)} />년으로</label>
      </div>
      {help && (
        <ul className="bulk-help">
          <li><b>필수</b>: 날짜, 상대팀, 스코어(우리:상대) — 예) <code>2026-07-16 상현중 10:3</code></li>
          <li>날짜는 <code>2026-07-16</code>, <code>7/16</code>, <code>7월 16일</code> 모두 가능, 시간은 <code>14:30</code>처럼 날짜 뒤에 (없으면 낮 12시)</li>
          <li>스코어 뒤에 장소를 쓰면 장소로 저장돼요</li>
          <li><code>득점 김태완2 김하민</code> 처럼 적으면 선수 기록도 같이 들어가요 (이름 뒤 숫자는 개수, 등번호는 <code>#7</code>)</li>
          <li><code>도움 …</code>, <code>출전 …</code>(골·도움은 없지만 뛴 선수)도 같은 방식이에요</li>
          <li>이미 있는 경기(같은 날 같은 상대)는 건너뛰어서, 다시 붙여넣어도 중복되지 않아요</li>
        </ul>
      )}

      {rows.length > 0 && (
        <ul className="past-preview" aria-label="미리보기">
          {rows.map(r => {
            const state = r.errors.length ? 'bad' : r.duplicate ? 'dup' : 'ok';
            const goals = r.stats.filter(s => s.goals > 0).map(s => `${name(s.playerId)}${s.goals > 1 ? ` ${s.goals}` : ''}`);
            const assists = r.stats.filter(s => s.assists > 0).map(s => `${name(s.playerId)}${s.assists > 1 ? ` ${s.assists}` : ''}`);
            const d = r.kickoff ? new Date(r.kickoff) : null;
            return (
              <li key={r.line} className={state}>
                <span className="pv-tag">{state === 'ok' ? '입력' : state === 'dup' ? '이미 있음' : '확인'}</span>
                <span className="pv-main">
                  <strong>{d ? `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}` : '날짜?'} vs {r.opponent || '?'}</strong>
                  {r.ourScore !== null && <b className="pv-score">{r.ourScore}:{r.oppScore}</b>}
                </span>
                <small className="muted">
                  {[r.venue, goals.length ? `득점 ${goals.join(' · ')}` : '', assists.length ? `도움 ${assists.join(' · ')}` : ''].filter(Boolean).join(' / ')}
                </small>
                {r.errors.map((e, i) => <em key={i} className="error">{r.line}번째 줄: {e}</em>)}
              </li>
            );
          })}
        </ul>
      )}
      {rows.length > 0 && (
        <p className="muted small" role="status">입력 {ok.length}경기{dup ? ` · 이미 있어서 건너뜀 ${dup}` : ''}{bad ? ` · 고쳐야 할 줄 ${bad} (이 줄들은 건너뛰어요)` : ''}</p>
      )}
      <button className="btn primary lg block" disabled={busy || ok.length === 0} onClick={() => void run()}>
        {busy ? '입력하는 중…' : ok.length ? `${ok.length}경기 한꺼번에 입력` : '입력할 경기가 없어요'}
      </button>
    </Sheet>
  );
}
