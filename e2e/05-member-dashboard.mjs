import { launch, outDir } from './pw.mjs';
import { installFake } from './fake-supabase.mjs';
import { signIn, signUp, skipWizard } from './flow.mjs';
const out = outDir();
const HOST = 'https://fake.supabase.test';
const b = await launch();
const errors = [];
let fails = 0;
const ok = (name, cond) => { if (!cond) fails++; console.log(cond ? 'PASS' : 'FAIL', name); };
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push('console: ' + m.text()));
const fake = installFake(ctx, HOST);
const { db } = fake;
const base = 'http://localhost:4173/';
await page.goto(base + '#/setup/admin12345');
await signUp(page, 'coach@team.dev', 'correct-horse-9');
await skipWizard(page, '연무FC');
await page.getByRole('heading', { name: '연무FC' }).waitFor();

// empty state first
await page.getByText('아직 기록된 경기가 없어요').waitFor();
ok('empty dashboard explains itself', (await page.getByText('아직 기록된 경기가 없어요').count()) === 1 && (await page.getByText('경기가 아직 없어요').count()) + (await page.getByText('끝난 경기가 아직 없어요').count()) >= 1);
ok('social cards are there even with no data', await page.getByRole('link', { name: /Instagram/ }).isVisible() && await page.getByRole('link', { name: /YouTube/ }).isVisible());
await page.screenshot({ path: `${out}/d0-empty.png` });

// seed a season
const yr = new Date().getFullYear();
const d = (m, day) => new Date(Date.UTC(yr, m, day, 10)).toISOString();
const mk = (id, kickoff, opp, us, ou) => db.matches.push({ id, kind: 'match', title: `vs ${opp}`, opponent: opp, kickoff, venue: '연무체육공원', notes: null, status: 'finished', our_score: us, opp_score: ou, quarters: [], potm_player_id: null, vote_deadline: null, tactic_id: null });
mk('11111111-0000-4000-8000-000000000001', d(0, 10), '송파FC', 3, 1);
mk('11111111-0000-4000-8000-000000000002', d(1, 14), '강남유나이티드', 1, 1);
mk('11111111-0000-4000-8000-000000000003', d(2, 7), '서초FC', 0, 2);
mk('11111111-0000-4000-8000-000000000004', d(3, 11), '마포FC', 4, 0);
mk('11111111-0000-4000-8000-000000000005', d(4, 2), '용산FC', 2, 1);
mk('11111111-0000-4000-8000-000000000006', d(5, 6), '관악FC', 1, 0);
const g = (mid, pid, goals, assists = 0) => db.match_stats.push({ match_id: mid, player_id: pid, played: true, goals, assists });
const M = n => `11111111-0000-4000-8000-00000000000${n}`;
g(M(1), 'p7', 2, 1); g(M(1), 'p9', 1); g(M(1), 'p8', 0, 2);
g(M(2), 'p9', 1);
g(M(4), 'p7', 2); g(M(4), 'p9', 1, 1); g(M(4), 'p8', 1, 1);
g(M(5), 'p7', 1, 0); g(M(5), 'p9', 1);
g(M(6), 'p8', 1);
await page.reload();
await page.getByRole('heading', { name: '연무FC' }).waitFor();
await page.getByText('경기 결과').first().waitFor();

const kpi = await page.locator('.kpi-grid').innerText();
ok('season tiles: 6 games, 3 wins, 1 draw, 2 losses → goals 11 against 5', /6/.test(kpi) && /11/.test(kpi) && /\b5\b/.test(kpi));
ok('win/draw/loss line', await page.getByText('4승').isVisible() && await page.getByText('1무').isVisible() && await page.getByText('1패').isVisible());
const strip = await page.locator('.form').getAttribute('aria-label');
ok('form strip shows the last five results oldest to newest', strip === '최근 5경기 무 패 승 승 승');
const rows = await page.locator('.result-list li').allInnerTexts();
ok('five newest results, newest first', rows.length === 5 && /관악FC/.test(rows[0]) && /강남유나이티드/.test(rows[4]));
ok('result row shows score and scorers', /1:0/.test(rows[0]) && /김하민/.test(rows[0]) && /김태완 2/.test(rows[2]));
await page.screenshot({ path: `${out}/d1-mobile.png`, fullPage: true });

// scoring tabs
const top = async () => (await page.locator('.rank-list li').allInnerTexts()).map(t => t.replace(/\s+/g, ' '));
let r = await top();
ok('top scorer first with goals (김태완 5)', /1 7 김태완 5/.test(r[0]) && /2 9 이유찬 4/.test(r[1]));
ok('scoring card is goals only (no assist / points tabs)', (await page.getByRole('tab', { name: '도움' }).count()) === 0 && (await page.getByRole('tab', { name: '공격포인트' }).count()) === 0);

// links
const ig = await page.getByRole('link', { name: /Instagram/ }).getAttribute('href');
const yt = await page.getByRole('link', { name: /YouTube/ }).getAttribute('href');
ok('Instagram link', ig === 'https://www.instagram.com/yeonmufc/');
ok('YouTube link', yt === 'https://www.youtube.com/@yeonmufc');
ok('external links open safely', (await page.locator('.soc').first().getAttribute('rel')) === 'noopener noreferrer' && (await page.locator('.soc').first().getAttribute('target')) === '_blank');
ok('no embedded iframe without a channel id', (await page.locator('.yt-embed').count()) === 0);

// result row opens the match page
await page.locator('.result-list a').first().click();
await page.getByText('경기 결과').first().waitFor();
ok('tapping a result opens the match', page.url().includes('#/m/'));

// desktop
const D = await b.newContext({ viewport: { width: 1280, height: 900 } });
const dp = await D.newPage();
dp.on('pageerror', e => errors.push('pageerror: ' + e.message));
installFake(D, HOST, fake);
await dp.goto(base);
await signIn(dp, 'coach@team.dev', 'correct-horse-9');
await dp.getByRole('heading', { name: '연무FC' }).waitFor();
await dp.screenshot({ path: `${out}/d2-desktop.png`, fullPage: true });
const overflow = await dp.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
ok('no horizontal scroll on desktop', !overflow);
const mo = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
ok('no horizontal scroll on phone', !mo);

console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no console errors');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
await b.close();
process.exit(fails || errors.length ? 1 : 0);
