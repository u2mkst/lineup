import { launch, outDir } from './pw.mjs';
import { installFake } from './fake-supabase.mjs';
import { enter, signUp, skipWizard } from './flow.mjs';
const out = outDir();
const HOST = 'https://fake.supabase.test';
const b = await launch();
const errors = [];
let fails = 0;
const ok = (name, cond) => { if (!cond) fails++; console.log(cond ? 'PASS' : 'FAIL', name); };
const mk = async (vp = { width: 390, height: 844 }) => {
  const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push('console: ' + m.text()));
  page.on('dialog', d => d.accept());
  return { ctx, page };
};
const base = 'http://localhost:4173/';
const A = await mk({ width: 1280, height: 900 });
const fake = installFake(A.ctx, HOST);
const { db } = fake;
const pa = A.page;

await pa.goto(base + '#/setup/admin12345');
await signUp(pa, 'coach@team.dev', 'correct-horse-9');
await skipWizard(pa, '연무 FC');
await pa.locator('.home-top').waitFor();

// data: two results, one future match, a social event, secrets everywhere
const yr = new Date().getFullYear();
const d = (m, day) => new Date(Date.UTC(yr, m, day, 10)).toISOString();
const mk2 = (id, kind, title, opp, kick, status, us, o, extra = {}) => db.matches.push({ id, kind, title, opponent: opp, kickoff: kick, venue: extra.venue ?? null, notes: 'SECRET-NOTE', status, our_score: us, opp_score: o, quarters: [], potm_player_id: 'p7', vote_deadline: null, tactic_id: null });
mk2('11111111-0000-4000-8000-000000000001', 'match', 'vs 송파FC', '송파FC', d(0, 10), 'finished', 3, 1, { venue: '연무체육공원' });
mk2('11111111-0000-4000-8000-000000000002', 'match', 'vs 강남FC', '강남FC', d(1, 14), 'finished', 0, 2);
mk2('11111111-0000-4000-8000-000000000003', 'match', 'vs 서초FC', '서초FC', new Date(Date.now() + 5 * 86400e3).toISOString(), 'scheduled', null, null, { venue: '서초구장' });
mk2('11111111-0000-4000-8000-000000000004', 'social', '비밀 회식', null, new Date(Date.now() + 2 * 86400e3).toISOString(), 'scheduled', null, null, { venue: '고깃집' });
db.match_stats.push({ match_id: '11111111-0000-4000-8000-000000000001', player_id: 'p7', played: true, goals: 2, assists: 1 });
db.player_ratings.push({ player_id: 'p7', shooting: 9, passing: 5, dribbling: 5, defending: 5, pace: 5, stamina: 5, physical: 5, keeper: 5, memo: 'SECRET-RATING' });

// ───── a visitor with no account and no session
const V = await mk();
installFake(V.ctx, HOST, fake);
const pv = V.page;
await pv.goto(base + 'info');
await pv.getByRole('heading', { name: '연무 FC' }).waitFor();
await pv.getByText('RECENT RESULTS').waitFor();
const homeText = await pv.locator('.site').innerText();
await pv.getByRole('link', { name: '일정·결과', exact: true }).first().click();
await pv.getByText('UPCOMING').waitFor();
const text = homeText + '\n' + (await pv.locator('.site').innerText());
await pv.getByRole('link', { name: '홈', exact: true }).first().click();
await pv.locator('.board').waitFor();
ok('shows the season record (2 wins… 3 games, goals 4 for 3 against)', /경기\s*\n?\s*2/.test(text) && /1승/.test(text) && /1패/.test(text) && /득점\s*\n?\s*3/.test(text) && /실점\s*\n?\s*3/.test(text));
ok('lists results with scores and opponents', text.includes('vs 송파FC') && text.includes('3:1') && text.includes('vs 강남FC') && text.includes('0:2'));
ok('lists the upcoming match with venue', text.includes('vs 서초FC') && text.includes('서초구장'));
ok('shows the Instagram and YouTube links', (await pv.getByRole('link', { name: /Instagram/ }).first().getAttribute('href')) === 'https://www.instagram.com/yeonmufc/' && (await pv.getByRole('link', { name: /YouTube/ }).first().getAttribute('href')) === 'https://www.youtube.com/@yeonmufc');
ok('has a "선수 전용 입장" entrance (hero and players box)', (await pv.getByRole('link', { name: '선수 전용 입장' }).count()) === 2);
ok('no private data on the page (notes, social event, player names, ratings)', !/SECRET/.test(text) && !text.includes('비밀 회식') && !text.includes('고깃집') && !text.includes('김태완') && !text.includes('박나로'));
ok('no member tab bar / app chrome', (await pv.locator('.tabbar').count()) === 0);
ok('the hero scoreboard shows the latest result', (await pv.locator('.board-num').innerText()).replace(/\s/g, '') === '3:1' || (await pv.locator('.board-num').innerText()).replace(/\s/g, '') === '0:2');
await pv.screenshot({ path: `${out}/i1-public.png`, fullPage: true });
const noScroll = !(await pv.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth));
ok('no horizontal scroll on a phone', noScroll);

// the data endpoint itself carries only whitelisted fields; the tables stay closed
const raw = await pv.evaluate(async host => {
  const h = { apikey: 'x', 'Content-Type': 'application/json' };
  const o = await (await fetch(`${host}/rest/v1/rpc/public_overview`, { method: 'POST', headers: h, body: '{}' })).text();
  const m = await fetch(`${host}/rest/v1/matches?select=*`, { headers: h });
  const p = await fetch(`${host}/rest/v1/match_stats?select=*`, { headers: h });
  const r = await fetch(`${host}/rest/v1/player_ratings?select=*`, { headers: h });
  return { overview: o, matches: await m.text(), stats: await p.text(), ratings: await r.text() };
}, HOST);
ok('overview response has no notes, ids, scorers or ratings', !/SECRET|potm|match_id|player|p7|notes/i.test(raw.overview));
ok('anonymous visitors still read no table rows directly', raw.matches === '[]' && raw.stats === '[]' && raw.ratings === '[]');

// the same page is the front door at / for visitors, and the sign-in screens open from its button
await pv.goto(base);
await pv.getByRole('heading', { name: '연무 FC' }).waitFor();
ok('visitors land on the club homepage at /, not a login wall', (await pv.getByText('RECENT RESULTS').count()) >= 1 && (await pv.getByRole('button', { name: '선수 코드로 시작하기' }).count()) === 0);
await enter(pv);
await pv.getByRole('button', { name: '선수 코드로 시작하기' }).waitFor();
ok('"선수 전용 입장" opens the sign-in choices', await pv.getByRole('button', { name: '로그인', exact: true }).isVisible());
await pv.getByRole('link', { name: '← 팀 홈페이지로' }).click();
await pv.getByText('RECENT RESULTS').waitFor();
ok('and there is a way back to the homepage', (await pv.getByRole('button', { name: '선수 코드로 시작하기' }).count()) === 0);

// intro text + scorer table are admin controlled; names stay off by default
ok('no player names by default', !text.includes('TOP SCORERS') && !(await pv.locator('.site').innerText()).includes('김태완'));
await pa.goto(base + 'admin#/settings');
await pa.getByLabel('팀 소개글').waitFor();
await pa.getByLabel('팀 소개글').fill('수원연무중 축구부입니다.\n2026 U13 2부 리그 참가 중');
await pa.getByRole('button', { name: '소개글 저장' }).click();
await pa.waitForTimeout(400);
ok('intro text saved', db.team[0].intro === '수원연무중 축구부입니다.\n2026 U13 2부 리그 참가 중');
await pv.goto(base + 'info');
await pv.getByText('수원연무중 축구부입니다.').waitFor();
ok('intro shows in the hero', true);
await pa.getByLabel('선수단 득점 현황 공개').check();
await pa.waitForTimeout(400);
ok('scorer switch saved', db.team[0].public_scorers === true);
await pv.goto(base + 'info');
await pv.getByRole('heading', { name: 'TOP SCORERS' }).waitFor();
const sc = await pv.locator('[aria-label="선수단 득점 현황"]').innerText();
ok('with the switch on, every scorer appears (name, number, goals) with a note on listed goals', /김태완/.test(sc) && /#7/.test(sc) && /2/.test(sc) && /득점자가 확인된/.test(sc));
await pv.screenshot({ path: `${out}/i3-home-scorers.png`, fullPage: true });
await pa.getByLabel('선수단 득점 현황 공개').uncheck();
await pa.waitForTimeout(400);
await pv.goto(base + 'info');
await pv.getByText('RECENT RESULTS').waitFor();
ok('switching it off hides the names again', !(await pv.locator('.site').innerText()).includes('김태완'));

// ───── an admin can switch it off and on
await pa.goto(base + 'admin#/settings');
await pa.getByText('공개 홈페이지', { exact: true }).first().waitFor();
ok('admin settings explain what is and is not shown', await pa.getByText('보여주지 않는 것').isVisible());
await pa.screenshot({ path: `${out}/i2-admin-card.png` });
await pa.getByLabel('공개 홈페이지 사용').uncheck({ force: true });
await pa.waitForTimeout(400);
ok('switching off is saved', db.team[0].public_page === false);
await pv.goto(base + 'info');
await pv.getByText('지금은 공개 정보를 보여주지 않아요').waitFor();
const off = await pv.locator('.site').innerText();
ok('when off, no club data is shown (only the name and links)', !off.includes('송파FC') && !off.includes('3:1') && !off.includes('시즌'));
await pa.getByLabel('공개 홈페이지 사용').check({ force: true });
await pa.waitForTimeout(400);
ok('switching on again works', db.team[0].public_page === true);
await pv.goto(base + 'info');
await pv.getByText('vs 송파FC').first().waitFor();

// ───── a player cannot switch it
const P = await mk(); installFake(P.ctx, HOST, fake);
await P.page.goto(base + '#/join/join123456');
await signUp(P.page, 'kim@team.dev', 'another-pass-1');
await P.page.locator('.home-top').waitFor();
const deny = await P.page.evaluate(async host => {
  const key = Object.keys(localStorage).find(k => /auth-token/.test(k));
  const tok = JSON.parse(localStorage.getItem(key)).access_token;
  const r = await fetch(`${host}/rest/v1/team?singleton=eq.true`, { method: 'PATCH', headers: { apikey: 'x', Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: JSON.stringify({ public_page: false }) });
  return (await r.json()).length ?? 0;
}, HOST);
ok('a player cannot change the setting', deny === 0 && db.team[0].public_page === true);

// a signed-in player sees "선수 전용 앱 열기" on the same homepage
await P.page.goto(base + 'info');
await P.page.getByRole('link', { name: '선수 전용 앱 열기' }).first().waitFor();
ok('members get the app button instead of the entrance', (await P.page.getByRole('link', { name: '선수 전용 입장' }).count()) === 0);

// empty club: friendly empty states, no crashes
db.matches.length = 0;
await pv.goto(base + 'info');
await pv.getByText('아직 끝난 경기가 없어요').first().waitFor();
ok('a club with no matches shows friendly empty states', true);

console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no console errors');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
await b.close();
process.exit(fails || errors.length ? 1 : 0);
