import { launch, outDir } from './pw.mjs';
import { installFake } from './fake-supabase.mjs';
import { signIn, signUp, skipWizard } from './flow.mjs';
const out = outDir();
const HOST = 'https://fake.supabase.test';
const b = await launch();
const errors = [];
let fails = 0;
const ok = (name, cond) => { if (!cond) fails++; console.log(cond ? 'PASS' : 'FAIL', name); };
const mk = async (vp = { width: 1280, height: 900 }) => {
  const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push('console: ' + m.text()));
  page.on('dialog', d => d.accept());
  return { ctx, page };
};
const base = 'http://localhost:4173/';
const A = await mk();
const fake = installFake(A.ctx, HOST);
const { db } = fake;
const pa = A.page;

// become admin through the setup link, skip the wizard
await pa.goto(base + '#/setup/admin12345');
await signUp(pa, 'coach@team.dev', 'correct-horse-9');
await skipWizard(pa, '연무FC');
await pa.locator('.home-top').waitFor();

// the member app links to the console, and the old #/admin address moves there
await pa.goto(base + '#/more');
ok('More page links to /admin', (await pa.getByRole('link', { name: /관리자 페이지/ }).getAttribute('href')) === '/admin');
await pa.goto(base + '#/admin');
await pa.waitForURL(u => u.pathname === '/admin');
ok('old #/admin redirects to /admin', new URL(pa.url()).pathname === '/admin');

// ───── overview
await pa.getByRole('heading', { name: '개요' }).waitFor();
await pa.getByText('연무FC 운영 현황').waitFor();
ok('own layout: sidebar with eight sections, no member tab bar', (await pa.locator('.adm-side nav a').count()) === 8 && (await pa.locator('.tabbar').count()) === 0);
await pa.getByText('선수 프로필이 연결되지 않은 팀원').waitFor().catch(() => undefined);
const tiles = await pa.locator('.adm-tiles').innerText();
ok('tiles show members 1 and players 6', /팀원\s*1/.test(tiles.replace(/\n/g, ' ')) && /선수\s*6/.test(tiles.replace(/\n/g, ' ')));
await pa.getByText('능력치를 평가하지 않은 선수').waitFor();
ok('to-do mentions unrated players (6)', /6\s*능력치를 평가하지 않은 선수/.test((await pa.locator('.todo-list').innerText()).replace(/\n/g, ' ')));
ok('join code is on the overview', await pa.getByLabel('합류코드').isVisible());
await pa.screenshot({ path: `${out}/a1-overview.png` });

// ───── players: bulk add from the console
await pa.getByRole('link', { name: '선수 관리' }).click();
await pa.getByRole('heading', { name: '선수 관리' }).waitFor();
await pa.getByRole('button', { name: '여러 명 한꺼번에' }).click();
await pa.getByLabel('선수 목록').fill('21 김하나 GK\n22 김둘 DF');
await pa.getByRole('button', { name: /2명 추가/ }).click();
await pa.waitForTimeout(500);
ok('players added from the console', db.players.some(p => p.name === '김하나') && db.players.some(p => p.name === '김둘'));
await pa.screenshot({ path: `${out}/a2-players.png` });

// ───── ratings
await pa.getByRole('link', { name: /능력치/ }).click();
await pa.getByText('관리자만 볼 수 있어요').first().waitFor();
await pa.locator('.rate-row', { hasText: '김하나' }).click();
await pa.getByLabel('김하나 골키핑').fill('8');
await pa.waitForTimeout(800);
ok('rating saved from the console', db.player_ratings.some(r => r.keeper === 8));

// ───── events: create, then record the result
await pa.getByRole('link', { name: '일정·기록' }).click();
await pa.getByRole('heading', { name: '일정·경기 기록' }).waitFor();
await pa.getByRole('button', { name: /새 일정/ }).click();
await pa.getByLabel(/상대/).first().fill('송파FC').catch(() => undefined);
await pa.getByRole('button', { name: /등록|저장/ }).last().click();
await pa.waitForTimeout(700);
ok('event created from the console', db.matches.length === 1);
// push it into the past so it needs a record
db.matches[0].kickoff = new Date(Date.now() - 3 * 86400e3).toISOString();
await pa.reload();
await pa.getByRole('link', { name: '개요' }).click();
await pa.getByText('경기가 끝났는데 기록을 입력하지 않은 경기').waitFor();
ok('to-do flags the finished-but-unrecorded match', true);
await pa.getByRole('button', { name: /경기가 끝났는데/ }).click();
await pa.getByRole('heading', { name: '일정·경기 기록' }).waitFor();
ok('"기록 필요" filter count shown', await pa.getByRole('radio', { name: /기록 필요 1/ }).isVisible());
await pa.getByRole('button', { name: '기록 입력' }).click();
await pa.screenshot({ path: `${out}/a3-record.png` });
await pa.keyboard.press('Escape');
await pa.screenshot({ path: `${out}/a4-events.png` });

// ───── settings
await pa.getByRole('link', { name: '구단 설정' }).click();
await pa.getByLabel('구단 이름').fill('연무 FC');
await pa.getByRole('button', { name: '저장', exact: true }).click();
await pa.waitForTimeout(500);
ok('club renamed from the console', db.team[0].name === '연무 FC');
ok('channels card is on the settings page', await pa.getByLabel('유튜브 계정').isVisible() && await pa.getByLabel('인스타그램 게시물 링크').isVisible());
ok('tab title names the club', (await pa.title()).includes('연무 FC'));

// deep link keeps the section after a reload
await pa.goto(base + 'admin#/members');
await pa.getByRole('heading', { name: '팀원·권한' }).waitFor();
ok('/admin#/members opens that section directly', true);

// ───── a player is turned away
const B = await mk({ width: 390, height: 844 });
installFake(B.ctx, HOST, fake);
const pb = B.page;
await pb.goto(base + '#/join/join123456');
await signUp(pb, 'kim@team.dev', 'another-pass-1');
await pb.locator('.home-top').waitFor();
await pb.goto(base + '#/more');
ok('players do not see the console link', (await pb.getByRole('link', { name: /관리자 페이지/ }).count()) === 0);
await pb.goto(base + 'admin');
await pb.getByText('관리자만 들어올 수 있어요').waitFor();
ok('a player at /admin is told it is admin-only', (await pb.locator('.adm-side').count()) === 0);
await pb.screenshot({ path: `${out}/a5-denied.png` });

// signed out visitors get the sign-in screen, not data
const C = await mk({ width: 390, height: 844 });
installFake(C.ctx, HOST, fake);
await C.page.goto(base + 'admin');
await C.page.getByRole('button', { name: '시작하기' }).waitFor();
ok('signed-out visitor sees only the sign-in screen', (await C.page.locator('.adm-side').count()) === 0);

// phone layout of the console
const D = await mk({ width: 390, height: 844 });
installFake(D.ctx, HOST, fake);
await D.page.goto(base);
await signIn(D.page, 'coach@team.dev', 'correct-horse-9');
await D.page.goto(base + 'admin');
await D.page.getByRole('heading', { name: '개요' }).waitFor();
await D.page.waitForTimeout(600);
await D.page.screenshot({ path: `${out}/a6-phone.png` });
ok('no horizontal scroll on the phone', !(await D.page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)));

console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no console errors');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
await b.close();
process.exit(fails || errors.length ? 1 : 0);
