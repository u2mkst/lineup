import { launch, outDir } from './pw.mjs';
import { installFake } from './fake-supabase.mjs';
import { signUp, skipWizard } from './flow.mjs';
const out = outDir();
const HOST = 'https://fake.supabase.test';
const b = await launch();
const errors = [];
let fails = 0;
const ok = (name, cond) => { if (!cond) fails++; console.log(cond ? 'PASS' : 'FAIL', name); };
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push('console: ' + m.text()));
page.on('dialog', d => d.accept());
const fake = installFake(ctx, HOST);
const { db } = fake;
const base = 'http://localhost:4173/';

await page.goto(base + '#/setup/admin12345');
await signUp(page, 'coach@team.dev', 'correct-horse-9');
await skipWizard(page, '연무 FC');
await page.locator('.home-top').waitFor();
await page.goto(base + 'admin#/events');
await page.getByRole('heading', { name: '일정·경기 기록' }).waitFor();
await page.getByRole('button', { name: '지난 경기 일괄 입력' }).click();

const box = page.getByLabel('지난 경기 목록');
const yr = new Date().getFullYear() - 1;   // a full past year, so every date is in the past
const lines = [
  `${yr}-03-07 상현중 10:3 상현레스피아 득점 김태완2 김하민 도움 이유찬`,
  `3/14 서초FC 1:0 득점 김태완`,
  `3월 21일 18:30 강남 유나이티드 2:2 연무체육공원 / 득점 김하민 #9 / 도움 김태완 / 출전 강예준`,
  `${yr}-03-28 마포FC 0:4`,
  `${yr}-04-04 용산FC 3:1 득점 홍길동`,
  `나중에 합시다`,
];
await box.fill(lines.join('\n'));
await page.getByLabel('기본 연도').fill(String(yr));
await page.locator('p[role="status"]').getByText(/입력 4경기/).waitFor();
const status = await page.locator('p[role="status"]').innerText();
ok('preview counts 4 good lines and 2 to fix', /입력 4경기/.test(status) && /고쳐야 할 줄 2/.test(status));
const prev = await page.locator('.past-preview').innerText();
ok('preview shows scorers resolved to names', prev.includes('득점 김태완 2 · 김하민'));
ok('preview says assists/appearances are not recorded', prev.includes('도움·출전은 기록하지 않아요') && !prev.includes('도움 이유찬'));
ok('preview explains the unknown player', prev.includes('홍길동') && prev.includes('선수 명단에 없는'));
ok('preview explains the line without a date', prev.includes('날짜를 읽을 수 없어요'));
await page.screenshot({ path: `${out}/b1-preview.png` });
ok('button says how many will be saved', await page.getByRole('button', { name: '4경기 한꺼번에 입력' }).isVisible());

// fix the two bad lines, then import
await box.fill(lines.slice(0, 4).join('\n') + '\n' + `${yr}-04-04 용산FC 3:1 득점 김태완\n`);
await page.getByRole('button', { name: '5경기 한꺼번에 입력' }).click();
await page.getByText('5경기를 입력했어요').waitFor();
await page.waitForTimeout(400);
ok('five finished matches were created', db.matches.length === 5 && db.matches.every(m => m.status === 'finished' && m.kind === 'match'));
const sang = db.matches.find(m => m.opponent === '상현중');
ok('score, place and title are right', sang.our_score === 10 && sang.opp_score === 3 && sang.venue === '상현레스피아' && sang.title === 'vs 상현중');
const stat = (m, name) => db.match_stats.find(s => s.match_id === m.id && s.player_id === db.players.find(p => p.name === name).id);
ok('goals saved per player, assists ignored', stat(sang, '김태완').goals === 2 && stat(sang, '김하민').goals === 1 && !stat(sang, '이유찬'));
ok('only goal columns are sent to the database', db.match_stats.every(r => Object.keys(r).sort().join() === 'goals,match_id,player_id'));
const gang = db.matches.find(m => m.opponent === '강남 유나이티드');
ok('time and #number understood; 도움/출전 parts ignored', new Date(gang.kickoff).getHours() === 18 && gang.venue === '연무체육공원' && stat(gang, '이유찬').goals === 1 && !stat(gang, '김태완') && !stat(gang, '강예준'));
ok('a match with no player columns has no stats', db.match_stats.filter(s => s.match_id === db.matches.find(m => m.opponent === '마포FC').id).length === 0);

// the list, the dashboard and the public numbers follow
await page.getByRole('radio', { name: '종료' }).click();
await page.getByText('vs 마포FC').first().waitFor().catch(() => undefined);
ok('the events list shows them as finished', (await page.locator('.adm-event').count()) === 5);
await page.screenshot({ path: `${out}/b2-events.png` });

// pasting the same list again does not duplicate
await page.getByRole('button', { name: '지난 경기 일괄 입력' }).click();
await page.getByLabel('지난 경기 목록').fill(lines.slice(0, 4).join('\n') + '\n' + `${yr}-04-04 용산FC 3:1 득점 김태완\n`);
await page.getByLabel('기본 연도').fill(String(yr));
await page.locator('p[role="status"]').getByText(/이미 있어서 건너뜀 5/).waitFor();
ok('re-pasting skips everything that exists', await page.getByRole('button', { name: '입력할 경기가 없어요' }).isDisabled());
await page.keyboard.press('Escape');

// spreadsheet paste with a header row
await page.getByRole('button', { name: '지난 경기 일괄 입력' }).click();
const sheet = `날짜\t상대\t점수\t장소\t득점\n${yr}-05-02\t광진FC\t5:2\t광진구장\t김태완2 김하민\n${yr}-05-09\t성동FC\t1:1\t\t김하민`;
await page.getByLabel('지난 경기 목록').fill(sheet);
await page.getByLabel('기본 연도').fill(String(yr));
await page.getByRole('button', { name: '2경기 한꺼번에 입력' }).click();
await page.getByText('2경기를 입력했어요').waitFor();
await page.waitForTimeout(300);
ok('spreadsheet rows with a header were imported', db.matches.length === 7 && db.matches.some(m => m.opponent === '광진FC' && m.venue === '광진구장') && db.matches.some(m => m.opponent === '성동FC' && m.venue === null));

// all-or-nothing: if the player rows fail, no match is left behind
const before = db.matches.length;
await page.route(`${HOST}/rest/v1/match_stats*`, route => route.request().method() === 'POST'
  ? route.fulfill({ status: 400, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: JSON.stringify({ code: '23514', message: 'boom' }) })
  : route.fallback());
await page.getByRole('button', { name: '지난 경기 일괄 입력' }).click();
await page.getByLabel('지난 경기 목록').fill(`${yr}-06-01 동작FC 2:0 득점 김태완2`);
await page.getByLabel('기본 연도').fill(String(yr));
await page.getByRole('button', { name: '1경기 한꺼번에 입력' }).click();
await page.getByText(/번호는 3자 이내/).first().waitFor().catch(() => undefined);
await page.waitForTimeout(500);
ok('when saving the player rows fails, the matches are rolled back', db.matches.length === before);

console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no console errors');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
await b.close();
process.exit(fails || errors.length ? 1 : 0);
