import { describe, expect, it } from 'vitest';
import { importable, parsePastMatches } from '../bulkMatches';

const roster = [
  { id: 'p7', number: '7', name: '김태완' }, { id: 'p8', number: '8', name: '김하민' }, { id: 'p9', number: '9', name: '이유찬' },
  { id: 'p1', number: '1', name: '강예준' }, { id: 'p20', number: '20', name: '박동명' }, { id: 'p21', number: '21', name: '박동명' },
];
const NOW = new Date('2026-12-01T12:00:00');
const parse = (text: string, existing: { kickoff: string; opponent: string | null }[] = []) => parsePastMatches(text, { defaultYear: 2026, roster, existing, now: NOW });
const day = (iso: string | null) => { const d = new Date(iso!); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };

describe('bulk past matches', () => {
  it('reads date, opponent, score and place from a plain line', () => {
    const [r] = parse('2026-07-16 상현중 10:3 상현레스피아');
    expect(r.errors).toEqual([]);
    expect([day(r.kickoff), r.opponent, r.ourScore, r.oppScore, r.venue]).toEqual(['2026-7-16 12:00', '상현중', 10, 3, '상현레스피아']);
  });

  it('understands many date styles and an optional time', () => {
    const rows = parse(['2026.07.16 A팀 1:0', '26-07-17 B팀 2-1', '7/18 C팀 3:3', '7월 19일 D팀 0:1', '2026년 7월 20일 E팀 4:2', '2026-07-21 18:30 F팀 5:0', '7.22 (수) G팀 1:1'].join('\n'));
    expect(rows.map(r => r.errors)).toEqual(rows.map(() => []));
    expect(rows.map(r => day(r.kickoff))).toEqual(['2026-7-16 12:00', '2026-7-17 12:00', '2026-7-18 12:00', '2026-7-19 12:00', '2026-7-20 12:00', '2026-7-21 18:30', '2026-7-22 12:00']);
    expect(rows.map(r => `${r.ourScore}:${r.oppScore}`)).toEqual(['1:0', '2:1', '3:3', '0:1', '4:2', '5:0', '1:1']);
  });

  it('keeps multi-word opponents and strips "vs"', () => {
    const [a, b] = parse('7/16 vs 강남 유나이티드 3:1 / 득점 김태완\n7/17 FC 1004 2:0');
    expect(a.opponent).toBe('강남 유나이티드');
    expect(b.opponent).toBe('FC 1004');
    expect([b.ourScore, b.oppScore]).toEqual([2, 0]);
  });

  it('reads scorers, assisters and players who took part, with counts', () => {
    const [r] = parse('2026-07-16 상현중 10:3 득점 김태완2 김하민 x3 이유찬(4) 도움 #8 2, 이유찬 출전 강예준');
    expect(r.errors).toEqual([]);
    const by = Object.fromEntries(r.stats.map(s => [s.playerId, s]));
    expect(by.p7).toMatchObject({ goals: 2, assists: 0, played: true });
    expect(by.p8).toMatchObject({ goals: 3, assists: 2 });
    expect(by.p9).toMatchObject({ goals: 4, assists: 1 });
    expect(by.p1).toMatchObject({ goals: 0, assists: 0, played: true });
  });

  it('a bare number after a name is its count, and "#7"/"7번" give a shirt number', () => {
    const [r] = parse('7/16 상현중 10:3 득점 김태완 2 #8 7번');
    expect(r.errors).toEqual([]);
    const by = Object.fromEntries(r.stats.map(s => [s.playerId, s.goals]));
    expect(by).toEqual({ p7: 3, p8: 1 }); // 김태완 2 + 7번 (the same player)
  });

  it('flags unknown names and duplicate names but still reads the rest', () => {
    const [r] = parse('7/16 상현중 10:3 득점 홍길동 박동명');
    expect(r.errors.join(' ')).toMatch(/홍길동/);
    expect(r.errors.join(' ')).toMatch(/이름이 같은 선수/);
    expect(parse('7/16 상현중 10:3 득점 #20')[0].errors).toEqual([]);
  });

  it('rejects goals or assists above the final score', () => {
    expect(parse('7/16 상현중 2:1 득점 김태완3')[0].errors.join(' ')).toMatch(/득점자 합계/);
    expect(parse('7/16 상현중 2:1 도움 김태완3')[0].errors.join(' ')).toMatch(/도움 합계/);
    expect(parse('7/16 상현중 3:1 득점 김태완2')[0].errors).toEqual([]); // fewer scorers than goals is fine
  });

  it('reports what is wrong with a line instead of guessing', () => {
    expect(parse('상현중 10:3')[0].errors[0]).toMatch(/날짜/);
    expect(parse('7/16 상현중')[0].errors.join(' ')).toMatch(/스코어/);
    expect(parse('7/16 10:3')[0].errors.join(' ')).toMatch(/상대팀/);
    expect(parse('2026-02-30 상현중 1:0')[0].errors[0]).toMatch(/없는 날짜/);
    expect(parse('2026-12-24 상현중 1:0')[0].errors[0]).toMatch(/미래/);
    expect(parse('7/16 상현중 120:3')[0].errors.length).toBeGreaterThan(0);
  });

  it('marks a match that already exists (same day, same opponent) or appears twice', () => {
    const existing = [{ kickoff: new Date(2026, 6, 16, 20, 0).toISOString(), opponent: '상현 중' }];
    const rows = parse('7/16 상현중 10:3\n7/17 서초FC 1:0\n7/17 서초fc 1:0', existing);
    expect(rows.map(r => r.duplicate)).toEqual([true, false, true]);
    expect(importable(rows)).toHaveLength(1);
  });

  it('skips blank lines and comments, and keeps real line numbers', () => {
    const rows = parse('# 2026 시즌\n\n7/16 상현중 10:3\n// 메모\n7/17 서초FC 1:0');
    expect(rows.map(r => r.line)).toEqual([3, 5]);
  });

  it('reads spreadsheet rows, with a header row or by position', () => {
    const withHeader = parse('날짜\t상대\t점수\t장소\t득점\t도움\n2026-07-16\t상현중\t10:3\t상현레스피아\t김태완2 김하민\t이유찬\n2026-07-23\t서초FC\t1:0\t\t김태완\t');
    expect(withHeader.map(r => r.errors)).toEqual([[], []]);
    expect(withHeader[0]).toMatchObject({ opponent: '상현중', venue: '상현레스피아', ourScore: 10, oppScore: 3 });
    expect(withHeader[0].stats.find(s => s.playerId === 'p7')?.goals).toBe(2);
    expect(withHeader[1]).toMatchObject({ opponent: '서초FC', venue: '' });

    const split = parse('날짜\t상대팀\t우리점수\t상대점수\n7/16\t상현중\t4\t2');
    expect([split[0].ourScore, split[0].oppScore, split[0].errors]).toEqual([4, 2, []]);

    const positional = parse('2026-07-16\t상현중\t10:3\t상현레스피아');
    expect(positional[0]).toMatchObject({ opponent: '상현중', venue: '상현레스피아', ourScore: 10 });
  });
});
