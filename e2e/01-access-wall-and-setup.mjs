import { launch, outDir } from './pw.mjs';
import { signUp as signUpFlow, skipWizard } from './flow.mjs';
import { installFake } from './fake-supabase.mjs';
const out = outDir();
const HOST = 'https://fake.supabase.test';
const b = await launch();
const errors = [];
const ok = (name, cond) => console.log(cond ? 'PASS' : 'FAIL', name);
const newPage = async (ctx) => {
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push('console: ' + m.text()));
  page.on('dialog', d => d.accept());
  return page;
};
const ctxA = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'light' });
const fake = installFake(ctxA, HOST);
const { db } = fake;
const page = await newPage(ctxA);
const base = 'http://localhost:4173/';
const signUp = (pg, email, pw = 'correct-horse-9') => signUpFlow(pg, email, pw);

// ───── 1. the wall: no account, no data ─────
await page.goto(base);
await page.getByRole('link', { name: '선수 전용 입장' }).first().waitFor();
ok('visitors only see the public homepage, no member data', (await page.locator('.tabbar').count()) === 0 && (await page.getByText('김하민').count()) === 0 && (await page.getByText('참석 투표', { exact: true }).count()) === 0);
await page.screenshot({ path: `${out}/v7-login.png` });

// ───── 2. first admin: sign up -> join screen -> setup code ─────
await signUp(page, 'coach@team.dev');
await page.getByText('합류코드를 입력해 주세요').waitFor();
await page.getByLabel('합류코드').fill('WRONGCODE1');
await page.getByRole('button', { name: '합류하기' }).click();
await page.getByText('코드가 맞지 않아요').waitFor();
ok('a wrong join code is refused', db.members.length === 0);
await page.getByRole('button', { name: '구단을 처음 만드는 사람이에요' }).click();
await page.getByLabel('설정 코드').fill('ADMIN12345');
await page.getByRole('button', { name: '관리자로 시작' }).click();
await skipWizard(page);
await page.locator('.home-top').waitFor();
ok('setup code makes the first admin', db.members[0]?.role === 'admin' && db.team_secret[0].admin_code === null);
ok('staff are not asked who they are', (await page.getByText('나는 누구인가요?').count()) === 0 && db.members[0].player_id === null);
// linking is optional and lives under 내 프로필
await page.goto(base + '#/me');
await page.screenshot({ path: `${out}/v7-link.png` });
await page.getByRole('button', { name: /김하민/ }).click();
await page.waitForTimeout(300);
ok('admin can link a player from the profile page', db.members[0].player_id === 'p8');
await page.goto(base + '#/');
await page.locator('.home-top').waitFor();

// ───── 3. admin schedules a match ─────
await page.getByRole('link', { name: '일정' }).click();
await page.getByRole('button', { name: /일정$/ }).first().click();
await page.getByLabel('상대팀').fill('강남FC');
await page.getByLabel('장소').fill('잠실 풋살장');
const soon = new Date(Date.now() + 4 * 86400e3); soon.setHours(20, 0, 0, 0);
const loc = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
await page.getByLabel('시작 일시').fill(loc(soon));
await page.getByRole('button', { name: '등록', exact: true }).click();
await page.getByText('일정 상세').waitFor();
ok('match saved with default title and kind', db.matches[0]?.title === 'vs 강남FC' && db.matches[0].kind === 'match');
await page.getByRole('radio', { name: '참석' }).click();
await page.waitForTimeout(300);
ok('admin voted for himself', db.attendance.some(a => a.player_id === 'p8' && a.status === 'yes'));
await page.screenshot({ path: `${out}/v7-event.png`, fullPage: true });
// admin votes on behalf of another player
await page.getByRole('button', { name: /^7\s*김태완/ }).click();
await page.getByRole('dialog').getByRole('button', { name: '불참' }).click();
await page.waitForTimeout(300);
ok('admin can vote for someone else', db.attendance.some(a => a.player_id === 'p7' && a.status === 'no'));

// ───── 4. home shows the next event and my vote ─────
await page.getByRole('link', { name: '홈' }).click();
await page.getByText('vs 강남FC').first().waitFor();
await page.waitForFunction(() => document.querySelector('.next-card [role=radio][aria-checked=true]'), null, { timeout: 8000 }).catch(() => {});
ok('home shows next event with vote state', await page.getByRole('radio', { name: '참석' }).getAttribute('aria-checked') === 'true');
await page.screenshot({ path: `${out}/v7-home.png`, fullPage: true });

// ───── 5. a finished match with a record ─────
const past = new Date(Date.now() - 3 * 86400e3); past.setHours(20, 0, 0, 0);
db.matches.push({ id: 'm-past-1', kind: 'match', title: '지난 정기전', opponent: '강남FC', kickoff: past.toISOString(), venue: '잠실', notes: null, status: 'scheduled', our_score: null, opp_score: null, quarters: [], potm_player_id: null, vote_deadline: null, tactic_id: null });
await page.goto(base + '#/m/m-past-1');
await page.getByText('일정 상세').waitFor();
await page.getByLabel('일정 메뉴').click();
await page.getByRole('menuitem', { name: '경기 기록 입력' }).click();
await page.getByLabel('우리 점수 늘리기').click(); await page.getByLabel('우리 점수 늘리기').click(); await page.getByLabel('우리 점수 늘리기').click();
await page.getByLabel('상대 점수 늘리기').click();
await page.getByRole('button', { name: '＋ 쿼터' }).click();
await page.getByLabel('1쿼터 우리 늘리기').click(); await page.getByLabel('1쿼터 우리 늘리기').click(); await page.getByLabel('1쿼터 우리 늘리기').click();
await page.getByLabel('이유찬 득점 늘리기').click(); await page.getByLabel('이유찬 득점 늘리기').click();
await page.getByLabel('김하민 득점 늘리기').click();
await page.locator('select.text-in').selectOption('p9');
await page.screenshot({ path: `${out}/v7-record-form.png` });
await page.getByRole('button', { name: '기록 저장' }).click();
await page.getByText('경기 결과').waitFor();
const pm = db.matches.find(x => x.id === 'm-past-1');
ok('result stored on the match', pm.status === 'finished' && pm.our_score === 3 && pm.opp_score === 1 && pm.potm_player_id === 'p9' && pm.quarters.length === 1);
ok('per-player stats stored', db.match_stats.some(s => s.player_id === 'p9' && s.goals === 2) && db.match_stats.some(s => s.player_id === 'p8' && s.goals === 1));
await page.screenshot({ path: `${out}/v7-result.png`, fullPage: true });

// ───── 6. records tab ─────
await page.getByRole('link', { name: '기록' }).click();
await page.getByText('시즌 승률').waitFor();
ok('win rate shows 100%', (await page.locator('.snap-main b').innerText()).includes('100%'));
await page.getByRole('tab', { name: '팀 기록' }).click();
ok('team card: goals per game 3.0', await page.locator('.stat-card', { hasText: '경기당 득점' }).innerText().then(t => t.includes('3.0')));
await page.getByRole('tab', { name: '개인 기록' }).click();
ok('top scorer is 이유찬 with 2 goals', await page.locator('.stat-card', { hasText: '득점왕' }).innerText().then(t => t.includes('이유찬') && t.includes('2골')));
ok('POTM is 이유찬', await page.locator('.stat-card', { hasText: 'POTM' }).innerText().then(t => t.includes('이유찬')));
await page.screenshot({ path: `${out}/v7-records.png`, fullPage: true });
await page.getByRole('tab', { name: '경기 목록' }).click();
ok('match list shows the result', (await page.getByText('3:1').count()) >= 1);

// ───── 7. roster page ─────
await page.getByRole('link', { name: '더보기' }).click();
await page.getByRole('link', { name: /선수단/ }).click();
await page.getByText('선수단 구성').waitFor();
ok('roster summary: 6 players, average age', (await page.locator('.roster-tiles').innerText()).includes('2') && (await page.getByText('총 6명').count()) === 1);
await page.screenshot({ path: `${out}/v7-roster.png`, fullPage: true });

// ───── 8. board: pinned notice shows on home ─────
await page.goto(base + '#/board');
await page.getByRole('button', { name: /글쓰기/ }).click();
await page.getByLabel('제목').fill('이번 주 집합 시간');
await page.getByLabel('내용').fill('8시 30분까지 모여 주세요');
await page.getByLabel(/공지로 고정/).check();
await page.getByRole('button', { name: '등록', exact: true }).click();
await page.getByText('이번 주 집합 시간').first().waitFor();
await page.getByLabel('댓글', { exact: true }).fill('확인했습니다');
await page.getByRole('button', { name: '등록' }).click();
await page.getByText('확인했습니다').waitFor();
ok('post pinned and commented', db.posts[0].pinned === true && db.post_comments.length === 1);
await page.goto(base);
await page.getByText('이번 주 집합 시간').waitFor();
ok('pinned post shows as notice on home', true);

// ───── 9. admin page: join code, team name, members ─────
await page.goto(base + 'admin');
await page.getByText('합류코드').first().waitFor();
ok('admin sees the join code', (await page.locator('.join-code').innerText()) === 'JOIN123456');
await page.getByRole('link', { name: '구단 설정' }).click();
await page.getByLabel('구단 이름').fill('수원 드래곤즈');
await page.getByRole('button', { name: '저장', exact: true }).click();
await page.waitForTimeout(300);
ok('team renamed', db.team[0].name === '수원 드래곤즈');
await page.screenshot({ path: `${out}/v7-admin.png`, fullPage: true });
await page.getByRole('button', { name: '코드 재발급' }).click();
await page.waitForTimeout(300);
ok('join code regenerated', db.team_secret[0].join_code.startsWith('NEWCODE'));
const code = db.team_secret[0].join_code;
await page.getByRole('link', { name: '팀원·권한' }).click();
await page.locator('.member-list').getByLabel(/메뉴$/).first().click();
await page.getByRole('menuitem', { name: '선수로 변경' }).click();
await page.getByText(/마지막 관리자/).waitFor();
ok('the last admin cannot be demoted', db.members[0].role === 'admin');
await page.keyboard.press('Escape');

// ───── 10. a second person: sign up, join with the code ─────
await page.goto(base); await page.getByText(/수원 드래곤즈/).first().waitFor();
await page.goto(base + '#/me');
await page.getByRole('button', { name: '로그아웃' }).click();
await page.getByRole('link', { name: '선수 전용 입장' }).first().waitFor();
await signUp(page, 'player@team.dev');
await page.getByText('합류코드를 입력해 주세요').waitFor();
await page.getByLabel('합류코드').fill('JOIN123456');           // the old code no longer works
await page.getByRole('button', { name: '합류하기' }).click();
await page.getByText('코드가 맞지 않아요').waitFor();
await page.getByLabel('합류코드').fill(code.toLowerCase());     // case-insensitive
await page.getByRole('button', { name: '합류하기' }).click();
await page.waitForTimeout(2500); await page.screenshot({ path: `${out}/dbg.png` });
await page.locator('.home-top').waitFor();
ok('player joined with the new code', db.members.some(m => m.role === 'player'));
await page.goto(base + '#/me');
ok('already linked players are not offered again', (await page.getByRole('button', { name: /김하민/ }).count()) === 0);
await page.getByRole('button', { name: /이유찬/ }).click();
await page.waitForTimeout(300);
await page.goto(base + '#/');
await page.locator('.home-top').waitFor();
await page.screenshot({ path: `${out}/v7-player-home.png`, fullPage: true });
ok('player sees the team name', (await page.getByRole('heading', { name: '수원 드래곤즈' }).count()) === 1);

// player can vote for self, cannot administer
await page.getByRole('link', { name: '일정' }).click();
await page.getByText('vs 강남FC').first().click();
await page.getByText('일정 상세').waitFor();
await page.getByRole('radio', { name: '미정' }).click();
await page.waitForTimeout(300);
ok('player voted for himself', db.attendance.some(a => a.player_id === 'p9' && a.status === 'maybe'));
ok('player has no admin menu', (await page.getByLabel('일정 메뉴').count()) === 0);
await page.getByRole('link', { name: '일정' }).click();
ok('player cannot register events', (await page.getByRole('button', { name: /일정$/ }).count()) === 0);
await page.goto(base + '#/more');
ok('player has no club-management row', (await page.getByRole('link', { name: /관리자 페이지/ }).count()) === 0);
await page.goto(base + 'admin');
ok('admin page shows no join code to a player', (await page.locator('.join-code').count()) === 0 || (await page.locator('.join-code').innerText()) === '-');
await page.screenshot({ path: `${out}/v7-player-more.png` });

console.log('errors:', JSON.stringify(errors));
await b.close();
