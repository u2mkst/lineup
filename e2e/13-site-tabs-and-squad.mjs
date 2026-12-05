import { launch, outDir } from './pw.mjs';
import { installFake } from './fake-supabase.mjs';
import { signUp, skipWizard } from './flow.mjs';
const out = outDir();
const HOST = 'https://fake.supabase.test';
const b = await launch();
const errors = []; let fails = 0;
const ok = (n, c) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', n); };
const mk = async vp => {
  const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push('console: ' + m.text()));
  return { ctx, page };
};
const base = 'http://localhost:4173/';
const A = await mk({ width: 1280, height: 900 });
const fake = installFake(A.ctx, HOST);
const { db } = fake;
await A.page.goto(base + '#/setup/admin12345');
await signUp(A.page, 'coach@team.dev', 'correct-horse-9');
await skipWizard(A.page, 'YEONMU FC');
await A.page.locator('.home-top').waitFor();

const yr = new Date().getFullYear();
const d = (m, day) => new Date(Date.UTC(yr, m, day, 10)).toISOString();
const M = (n, opp, kick, status, us, o, venue) => db.matches.push({ id: `22222222-0000-4000-8000-00000000000${n}`, kind: 'match', title: `vs ${opp}`, opponent: opp, kickoff: kick, venue, notes: 'SECRET-NOTE', status, our_score: us, opp_score: o, quarters: [], potm_player_id: null, vote_deadline: null, tactic_id: null });
M(1, '송파FC', d(0, 10), 'finished', 3, 1, '연무체육공원');
M(2, '강남FC', d(1, 14), 'finished', 0, 2, null);
M(3, '상현중', d(2, 7), 'finished', 5, 5, '상현구장');
for (let i = 4; i <= 8; i++) M(i, `팀${i}`, d(3, i), 'finished', i, 1, null);
M(9, '서초FC', new Date(Date.now() + 5 * 86400e3).toISOString(), 'scheduled', null, null, '서초구장');
M(10, '용인FC', new Date(Date.now() + 12 * 86400e3).toISOString(), 'scheduled', null, null, null);
const ids = db.matches.map(m => m.id);
db.players.length = 0;
db.players.push(
  { id: 'a1', number: '1', name: '김골키', pos: 'GK' }, { id: 'a2', number: '4', name: '박수비', pos: 'DF' },
  { id: 'a3', number: '8', name: '이미드', pos: 'MF' }, { id: 'a4', number: '10', name: '신공격', pos: 'FW' }, { id: 'a5', number: '9', name: '최공격', pos: 'FW' });
const stat = (mid, pid, goals) => db.match_stats.push({ match_id: mid, player_id: pid, goals, played: true, assists: 0 });
stat('22222222-0000-4000-8000-000000000001', 'a4', 2);
stat('22222222-0000-4000-8000-000000000003', 'a4', 1);
stat('22222222-0000-4000-8000-000000000001', 'a5', 1);
db.player_ratings.push({ player_id: 'a4', shooting: 9, passing: 5, dribbling: 5, defending: 5, pace: 5, stamina: 5, physical: 5, keeper: 5, memo: 'SECRET-RATING' });

// ── squad switched off: no squad tab, squad page explains
db.team[0].public_roster = false;
const V = await mk({ width: 390, height: 844 });
installFake(V.ctx, HOST, fake);
const pv = V.page;
await pv.goto(base + 'info');
await pv.locator('.board').waitFor();
ok('tabs: 홈 · 일정·결과 · 미디어 (no 선수단 while the squad is off)', (await pv.locator('.site-menu a').allInnerTexts()).join('|') === '홈|일정·결과|미디어');
await pv.goto(base + 'info/squad');
await pv.getByText('선수단 정보는 아직 공개되지 않았어요').waitFor();
ok('squad page explains it is not public', true);
await pv.goto(base + 'info/squad/10');
await pv.getByText('선수단 정보는 아직 공개되지 않았어요').waitFor();
ok('a player page does not leak a name while off', !(await pv.locator('.site').innerText()).includes('신공격'));

// ── switched on from the admin page
await A.page.goto(base + 'admin#/settings');
await A.page.getByLabel('선수단 페이지 공개').check({ force: true });
await A.page.waitForTimeout(400);
ok('admin switch saves public_roster', db.team[0].public_roster === true);
await A.page.screenshot({ path: `${out}/s0-admin.png` });

await pv.goto(base + 'info');
await pv.locator('.board').waitFor();
ok('tabs now include 선수단', (await pv.locator('.site-menu a').allInnerTexts()).join('|') === '홈|일정·결과|선수단|미디어');
ok('home marks its own tab', (await pv.locator('.site-menu a[aria-current="page"]').innerText()) === '홈');
ok('home shows only the latest 5 results', (await pv.locator('#match .pub-row').count()) === 5);

// tab navigation does not reload the page
await pv.evaluate(() => { window.__same = true; });
await pv.locator('.site-menu').getByRole('link', { name: '일정·결과' }).click();
await pv.getByText('UPCOMING').waitFor();
ok('schedule tab: URL, no reload, tab highlighted', pv.url().endsWith('/info/schedule') && (await pv.evaluate(() => window.__same === true)) && (await pv.locator('.site-menu a[aria-current="page"]').innerText()) === '일정·결과');
ok('schedule lists both upcoming matches with venue', (await pv.locator('.fixture-list li').count()) === 2 && (await pv.locator('.fixture-list').innerText()).includes('서초구장'));
ok('schedule lists every finished match (8), not just five', (await pv.locator('#results .pub-row').count()) === 8);
await pv.screenshot({ path: `${out}/s1-schedule.png`, fullPage: true });

await pv.locator('.site-menu').getByRole('link', { name: '선수단' }).click();
await pv.locator('.squad-grid').first().waitFor();
const cards = await pv.locator('.player-card strong').allInnerTexts();
ok('squad grouped by position, numbers ascending (GK, DF, MF, FW: 9 before 10)', cards.join(',') === '김골키,박수비,이미드,최공격,신공격');
ok('top scorer card shows season goals; others without goals show none', (await pv.locator('.player-card', { hasText: '신공격' }).innerText()).includes('3골') && !(await pv.locator('.player-card', { hasText: '김골키' }).innerText()).includes('골 '));
ok('photo slot placeholder on every card', (await pv.locator('.player-card .portrait').count()) === 5);
await pv.screenshot({ path: `${out}/s2-squad.png`, fullPage: true });

// player page
await pv.locator('.player-card', { hasText: '신공격' }).click();
await pv.getByRole('heading', { name: '신공격' }).waitFor();
ok('player URL is /info/squad/<number>', pv.url().endsWith('/info/squad/10'));
const ptext = await pv.locator('.site').innerText();
ok('player page: position, number, season goals', /공격수/.test(ptext) && /#10/.test(ptext) && (await pv.locator('.player-stats li').first().innerText()).replace(/\s/g, '').includes('3골'));
ok('goal log lists the two matches with scorelines', (await pv.locator('.player-page .pub-row').count()) === 2 && /송파FC/.test(ptext) && /상현중/.test(ptext) && /2골/.test(ptext));
ok('photo and signature placeholders are on the page', (await pv.locator('.portrait.large').count()) === 1 && (await pv.locator('.signature').count()) === 1);
ok('no private data (notes, ratings, other players\' goal logs)', !/SECRET/.test(ptext));
ok('the squad tab stays highlighted on a player page', (await pv.locator('.site-menu a[aria-current="page"]').innerText()) === '선수단');
await pv.screenshot({ path: `${out}/s3-player.png`, fullPage: true });
await pv.getByRole('link', { name: /다른 선수|#9 최공격/ }).first().click();
await pv.getByRole('heading', { name: '최공격' }).waitFor();
ok('previous/next player links move through the squad', pv.url().endsWith('/info/squad/9'));
ok('no horizontal scroll on a phone', !(await pv.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)));

// direct load of a player page and of a missing one (real paths work on reload)
await pv.goto(base + 'info/squad/10');
await pv.getByRole('heading', { name: '신공격' }).waitFor();
ok('player page works on a fresh load', true);
await pv.goto(base + 'info/squad/99');
await pv.getByText('이 선수를 찾을 수 없어요').waitFor();
ok('unknown number shows a friendly message and a way back', (await pv.getByRole('link', { name: /선수단으로/ }).count()) === 1);

// browser back goes to the previous page
await pv.goto(base + 'info/squad');
await pv.locator('.squad-grid').first().waitFor();
await pv.locator('.player-card', { hasText: '박수비' }).click();
await pv.getByRole('heading', { name: '박수비' }).waitFor();
await pv.goBack();
await pv.locator('.squad-grid').first().waitFor();
ok('browser back returns to the squad list', pv.url().endsWith('/info/squad'));

// the raw response carries only the whitelisted squad fields
const raw = await pv.evaluate(async host => (await (await fetch(`${host}/rest/v1/rpc/public_overview`, { method: 'POST', headers: { apikey: 'x', 'Content-Type': 'application/json' }, body: '{}' })).text()), HOST);
ok('overview has the squad but never ratings, notes or ids', raw.includes('신공격') && !/SECRET|shooting|memo|"id"|notes/.test(raw));

// desktop look + skeleton while slow
const D = await mk({ width: 1280, height: 900 });
installFake(D.ctx, HOST, fake);
await D.page.goto(base + 'info/squad');
await D.page.locator('.squad-grid').first().waitFor();
await D.page.screenshot({ path: `${out}/s4-squad-desktop.png`, fullPage: true });
D.page.on('close', () => {});
const S2 = await mk({ width: 390, height: 844 });
installFake(S2.ctx, HOST, fake);
let go; const gate = new Promise(r => { go = r; });
await S2.ctx.route('**/rest/v1/rpc/public_overview', async r => { await gate; await r.fallback(); });
await S2.page.goto(base + 'info/squad');
await S2.page.locator('.squad-grid .sk').first().waitFor();
ok('squad page shows skeleton cards while loading', (await S2.page.locator('.squad-grid .sk-tile').count()) === 8);
ok('and the squad tab is already there (no layout jump)', (await S2.page.locator('.site-menu a', { hasText: '선수단' }).count()) === 1);
go();
await S2.page.locator('.player-card').first().waitFor();
ok('skeletons replaced by cards', (await S2.page.locator('.squad-grid .sk').count()) === 0);

await b.close();
if (errors.length) { console.log(errors); fails++; }
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
