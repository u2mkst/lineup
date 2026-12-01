import type { Player } from '../types';

/**
 * Bulk entry of matches that were already played: one line per match, typed by hand or pasted from a spreadsheet.
 *
 *   2026-07-16 상현중 10:3 상현레스피아 득점 김태완2 김하민 도움 이유찬 출전 강예준
 *   7/16 14:00 vs 상현중 10-3 / 득점 #7 2, 김하민
 *   7월 16일 상현중 10:3
 *
 * Date, opponent and score are required; place, scorers (득점), assisters (도움) and players who took part (출전) are optional.
 * Tab-separated rows (spreadsheet) work too, with or without a header row: 날짜 시간 상대 점수 장소 득점 도움 출전.
 */

export interface PastMatchRow {
  /** 1-based line in the pasted text */
  line: number;
  kickoff: string | null;
  opponent: string;
  venue: string;
  ourScore: number | null;
  oppScore: number | null;
  /** one entry per player mentioned in 득점 / 도움 / 출전 */
  stats: { playerId: string; played: boolean; goals: number; assists: number }[];
  errors: string[];
  /** a match against the same opponent on the same day already exists (or appears twice in the paste) */
  duplicate: boolean;
}

export interface ParseOptions {
  /** used when a date has no year */
  defaultYear: number;
  roster: Pick<Player, 'id' | 'name' | 'number'>[];
  existing?: { kickoff: string; opponent: string | null }[];
  now?: Date;
}

const KEYWORDS = '득점|도움|출전';
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, '');

interface DateParts { y: number; m: number; d: number }

/** Reads a date at the start of the text. Returns what is left after it. */
function takeDate(text: string, defaultYear: number): { date: DateParts; rest: string } | null {
  const tries: [RegExp, (m: RegExpExecArray) => DateParts][] = [
    [/^(\d{4})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})/, m => ({ y: +m[1], m: +m[2], d: +m[3] })],
    [/^(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일?/, m => ({ y: +m[1], m: +m[2], d: +m[3] })],
    [/^(\d{2})[-./](\d{1,2})[-./](\d{1,2})(?=\s|$)/, m => ({ y: 2000 + +m[1], m: +m[2], d: +m[3] })],
    [/^(\d{1,2})\s*월\s*(\d{1,2})\s*일?/, m => ({ y: defaultYear, m: +m[1], d: +m[2] })],
    [/^(\d{1,2})[-./](\d{1,2})(?=\s|$)/, m => ({ y: defaultYear, m: +m[1], d: +m[2] })],
  ];
  for (const [re, make] of tries) {
    const m = re.exec(text);
    if (m) return { date: make(m), rest: text.slice(m[0].length) };
  }
  return null;
}

/** Splits "득점 김태완2 김하민 도움 이유찬" into its sections. */
function splitSections(text: string): { main: string; sections: Record<string, string> } {
  const re = new RegExp(`(?:^|[\\s/|;,])(${KEYWORDS})\\s*[:：]?\\s*`, 'g');
  const hits = [...text.matchAll(re)];
  if (!hits.length) return { main: text, sections: {} };
  const sections: Record<string, string> = {};
  hits.forEach((h, i) => {
    const start = (h.index ?? 0) + h[0].length;
    const end = i + 1 < hits.length ? hits[i + 1].index ?? text.length : text.length;
    sections[h[1]] = ((sections[h[1]] ?? '') + ' ' + text.slice(start, end)).trim();
  });
  return { main: text.slice(0, hits[0].index ?? 0), sections };
}

interface Mention { id: string; count: number }

/**
 * Names with an optional count: "김태완2", "김태완 2", "김태완 x2", "김태완(2)". A player can also be given by shirt
 * number: "#7" or "7번" (then "#7 2" means two). A bare number only ever counts the player named just before it.
 */
function parseNames(text: string, roster: ParseOptions['roster'], errors: string[], what: string): Mention[] {
  const out: Mention[] = [];
  const unknown: string[] = [];
  const ambiguous: string[] = [];
  const tokens = text.replace(/[,、/|;]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  let counted = true; // the last mention already has an explicit count
  for (const raw of tokens) {
    if (/^\d{1,2}$/.test(raw) && out.length && !counted) { out[out.length - 1].count = +raw; counted = true; continue; }
    if (/^[x×*]\d{1,2}$/i.test(raw) && out.length && !counted) { out[out.length - 1].count = +raw.slice(1); counted = true; continue; }

    let t = raw;
    let count = 1;
    let explicit = false;
    const paren = /^(.+?)[(（](\d{1,2})[)）]$/.exec(t);
    const trail = /^(.*?[^\d\s#])(?:[x×*])?(\d{1,2})$/i.exec(t);
    if (paren) { t = paren[1]; count = +paren[2]; explicit = true; }
    else if (trail && !/^\d+번$/.test(t)) { t = trail[1]; count = +trail[2]; explicit = true; }

    const num = /^(?:#(\d{1,3})|(\d{1,3})번)$/.exec(t);
    const hits = num ? roster.filter(p => p.number === String(+(num[1] ?? num[2]))) : roster.filter(p => norm(p.name) === norm(t));
    if (hits.length === 0) unknown.push(raw);
    else if (hits.length > 1) ambiguous.push(t);
    else { out.push({ id: hits[0].id, count }); counted = explicit; }
  }
  if (unknown.length) errors.push(`${what}: 선수 명단에 없는 이름이에요 (${unknown.join(', ')})`);
  if (ambiguous.length) errors.push(`${what}: 이름이 같은 선수가 둘 이상이에요 (${ambiguous.join(', ')}) — 등번호로 적어 주세요 (#7)`);
  return out;
}

function parseLine(raw: string, line: number, o: ParseOptions): PastMatchRow {
  const row: PastMatchRow = { line, kickoff: null, opponent: '', venue: '', ourScore: null, oppScore: null, stats: [], errors: [], duplicate: false };
  const text = raw.trim();
  const d = takeDate(text, o.defaultYear);
  if (!d) { row.errors.push('날짜를 읽을 수 없어요 (예: 2026-07-16, 7/16, 7월 16일)'); return row; }

  let rest = d.rest.replace(/^\s*[(（][월화수목금토일][)）]/, '');
  let hh = 12;
  let mm = 0;
  const time = /^\s*(\d{1,2}):(\d{2})(?=\s|$)/.exec(rest);
  if (time && +time[1] < 24 && +time[2] < 60) { hh = +time[1]; mm = +time[2]; rest = rest.slice(time[0].length); }

  const { main, sections } = splitSections(rest);
  const when = new Date(d.date.y, d.date.m - 1, d.date.d, hh, mm);
  if (when.getFullYear() !== d.date.y || when.getMonth() !== d.date.m - 1 || when.getDate() !== d.date.d) row.errors.push(`없는 날짜예요 (${d.date.y}-${d.date.m}-${d.date.d})`);
  else if (when.getTime() > (o.now ?? new Date()).getTime()) row.errors.push('아직 치르지 않은 경기예요 (미래 날짜)');
  else row.kickoff = when.toISOString();

  // score: the first "10:3" / "10-3" standing on its own
  const sc = /(?:^|\s)(\d{1,2})\s*[:\-–]\s*(\d{1,2})(?=\s|$)/.exec(main);
  if (!sc) row.errors.push('스코어를 찾을 수 없어요 (예: 10:3)');
  else { row.ourScore = +sc[1]; row.oppScore = +sc[2]; }

  const before = sc ? main.slice(0, sc.index) : main;
  const after = sc ? main.slice(sc.index + sc[0].length) : '';
  row.opponent = before.replace(/^\s*(vs\.?|VS\.?|대)\s+/i, '').replace(/[/|;,\s]+$/g, '').trim();
  row.venue = after.replace(/^\s*(장소|구장|@)\s*[:：]?\s*/, '').replace(/[/|;,\s]+$/g, '').replace(/^[/|;,\s]+/, '').trim();
  if (!row.opponent) row.errors.push('상대팀을 찾을 수 없어요');
  if (row.opponent.length > 30) row.errors.push('상대팀 이름이 너무 길어요 (30자 이내)');
  if (row.venue.length > 60) row.errors.push('장소가 너무 길어요 (60자 이내)');

  const stats = new Map<string, { playerId: string; played: boolean; goals: number; assists: number }>();
  const touch = (id: string) => {
    let s = stats.get(id);
    if (!s) stats.set(id, (s = { playerId: id, played: true, goals: 0, assists: 0 }));
    return s;
  };
  for (const m of parseNames(sections['출전'] ?? '', o.roster, row.errors, '출전')) touch(m.id);
  const goals = parseNames(sections['득점'] ?? '', o.roster, row.errors, '득점');
  const assists = parseNames(sections['도움'] ?? '', o.roster, row.errors, '도움');
  for (const m of goals) touch(m.id).goals += m.count;
  for (const m of assists) touch(m.id).assists += m.count;
  row.stats = [...stats.values()];

  const sumGoals = row.stats.reduce((a, s) => a + s.goals, 0);
  const sumAssists = row.stats.reduce((a, s) => a + s.assists, 0);
  if (row.ourScore !== null) {
    if (sumGoals > row.ourScore) row.errors.push(`득점자 합계(${sumGoals})가 우리 점수(${row.ourScore})보다 커요`);
    if (sumAssists > row.ourScore) row.errors.push(`도움 합계(${sumAssists})가 우리 점수(${row.ourScore})보다 커요`);
  }
  if (row.stats.some(s => s.goals > 20 || s.assists > 20)) row.errors.push('한 경기에서 한 선수의 득점·도움은 20개까지예요');
  if ((row.ourScore ?? 0) > 99 || (row.oppScore ?? 0) > 99) row.errors.push('점수는 99까지예요');
  return row;
}

const HEADER: [RegExp, string][] = [
  [/^(날짜|일자|일시)$/, 'date'], [/^시간$/, 'time'], [/^(상대|상대팀)$/, 'opp'], [/^(점수|스코어|결과)$/, 'score'],
  [/^(우리|우리점수|우리팀)$/, 'us'], [/^(상대점수|실점)$/, 'them'], [/^(장소|구장)$/, 'venue'],
  [/^(득점|득점자)$/, 'goals'], [/^(도움|도움자)$/, 'assists'], [/^(출전|출전자)$/, 'played'],
];
const POSITIONAL = ['date', 'opp', 'score', 'venue', 'goals', 'assists', 'played'];

/** Turns a tab-separated spreadsheet row into the one-line form so one parser reads both. */
function fromColumns(cells: string[], columns: string[]): string {
  const get = (k: string) => (cells[columns.indexOf(k)] ?? '').trim();
  const score = get('score') || (get('us') !== '' && get('them') !== '' ? `${get('us')}:${get('them')}` : '');
  const parts = [get('date'), get('time'), get('opp'), score, get('venue')];
  const extra = [['득점', get('goals')], ['도움', get('assists')], ['출전', get('played')]].filter(([, v]) => v).map(([k, v]) => `${k} ${v}`);
  return [...parts.filter(Boolean), ...extra].join(' ');
}

export function parsePastMatches(input: string, o: ParseOptions): PastMatchRow[] {
  const lines = input.split(/\r?\n/);
  const rows: PastMatchRow[] = [];
  let columns: string[] = POSITIONAL;
  lines.forEach((raw, i) => {
    if (!raw.trim() || /^\s*(#|\/\/)/.test(raw)) return;
    let text = raw;
    if (raw.includes('\t')) {
      const cells = raw.split('\t');
      const asHeader = cells.map(c => HEADER.find(([re]) => re.test(c.trim()))?.[1] ?? '');
      if (asHeader.filter(Boolean).length >= 2 && asHeader.includes('date')) { columns = asHeader; return; }
      text = fromColumns(cells, columns);
    }
    rows.push(parseLine(text, i + 1, o));
  });

  const taken = new Set((o.existing ?? []).map(m => `${dayKey(new Date(m.kickoff))}|${norm(m.opponent ?? '')}`));
  for (const r of rows) {
    if (!r.kickoff || !r.opponent) continue;
    const key = `${dayKey(new Date(r.kickoff))}|${norm(r.opponent)}`;
    if (taken.has(key)) r.duplicate = true;
    taken.add(key);
  }
  return rows;
}

/** Rows that will be saved: no errors, not a duplicate. */
export const importable = (rows: PastMatchRow[]) => rows.filter(r => r.errors.length === 0 && !r.duplicate && r.kickoff && r.ourScore !== null && r.oppScore !== null);
