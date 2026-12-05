import { launch, outDir } from './pw.mjs';
import { installFake } from './fake-supabase.mjs';
import { signUp, signIn } from './flow.mjs';
const out = outDir();
const HOST = 'https://fake.supabase.test';
const b = await launch();
const errors = [];
let fails = 0;
const ok = (name, cond) => { if (!cond) fails++; console.log(cond ? 'PASS' : 'FAIL', name); };
const mk = async () => {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push('console: ' + m.text()));
  page.on('dialog', d => d.accept());
  return { ctx, page };
};
const base = 'http://localhost:4173/';

// ───── 1. first admin: opens the one-time setup link, signs up, walks the wizard
const A = await mk();
const fake = installFake(A.ctx, HOST);
const { db } = fake;
const pa = A.page;
await pa.goto(base + '#/setup/admin12345');
await pa.getByText('구단을 만드는 링크로 들어오셨어요').waitFor();
await pa.screenshot({ path: `${out}/o1-welcome.png` });
await pa.getByRole('button', { name: '시작하기' }).click();
await pa.getByLabel('이메일').fill('bad');
ok('next is disabled for an invalid e-mail', await pa.getByRole('button', { name: '다음' }).isDisabled());
await pa.getByLabel('이메일').fill('coach@team.dev');
await pa.getByRole('button', { name: '다음' }).click();
await pa.getByLabel('비밀번호', { exact: true }).fill('abc');
ok('sign-up is disabled until the password is strong enough', await pa.getByRole('button', { name: '가입하기' }).isDisabled());
await pa.getByLabel('비밀번호', { exact: true }).fill('correct-horse-9');
await pa.screenshot({ path: `${out}/o2-password.png` });
await pa.getByRole('button', { name: '가입하기' }).click();
// no code typing: straight into the wizard
await pa.getByText('구단 이름을 정해 주세요').waitFor();
ok('setup link made the signer an admin without typing a code', db.members.length === 1 && db.members[0].role === 'admin');
ok('one-time code is consumed', db.team_secret[0].admin_code === null);
ok('pending code forgotten on this device', await pa.evaluate(() => localStorage.getItem('chukgubang:pending')) === null);
await pa.getByLabel('구단 이름').fill('한강 FC');
await pa.screenshot({ path: `${out}/o3-name.png` });
await pa.getByRole('button', { name: '다음' }).click();
await pa.getByText(/선수 \d+명이 이미 있어요/).waitFor();
ok('club renamed', db.team[0].name === '한강 FC');
await pa.screenshot({ path: `${out}/o4-roster.png` });
const before = db.players.length;
await pa.getByRole('button', { name: '비우고 새로 시작하기' }).click();
await pa.getByText('선수 이름이 뭐예요?').waitFor();
ok('sample roster cleared', db.players.length === 0);
// two players, one at a time
const add = async (name, num, pos) => {
  await pa.getByLabel('선수 이름').fill(name);
  await pa.getByRole('button', { name: '다음' }).click();
  await pa.getByText(`${name} 선수의 등번호는요?`).waitFor();
  await pa.getByLabel('등번호').fill(num);
  await pa.getByRole('button', { name: '다음' }).click();
  await pa.getByText('주로 어느 자리에서 뛰어요?').waitFor();
  await pa.getByRole('radio', { name: new RegExp(pos) }).click();
  await pa.getByRole('button', { name: '추가하기' }).click();
};
await add('김철수', '7', '미드필더');
await pa.getByText('1명 등록했어요').waitFor();
await pa.screenshot({ path: `${out}/o5-added.png` });
await pa.getByRole('button', { name: '한 명 더 추가' }).click();
await pa.getByLabel('선수 이름').fill('이영희');
await pa.getByRole('button', { name: '다음' }).click();
await pa.getByLabel('등번호').fill('7');
ok('duplicate number is blocked with the owner named', await pa.getByText('김철수 선수가 이미 쓰는 번호예요').isVisible() && await pa.getByRole('button', { name: '다음' }).isDisabled());
await pa.getByLabel('등번호').fill('10');
await pa.getByRole('button', { name: '다음' }).click();
await pa.getByRole('radio', { name: /공격수/ }).click();
await pa.getByRole('button', { name: '추가하기' }).click();
await pa.getByText('2명 등록했어요').waitFor();
ok('players saved on the server', db.players.length === 2 && db.players.some(p => p.name === '이영희' && p.number === '10' && p.pos === 'FW'));
await pa.getByRole('button', { name: '다 됐어요' }).click();
// first event
await pa.getByText('다음 경기나 연습이 정해졌나요?').waitFor();
await pa.getByRole('button', { name: '일정 등록하기' }).click();
await pa.getByRole('radio', { name: '경기' }).click();
await pa.getByLabel('상대팀').fill('송파FC');
await pa.screenshot({ path: `${out}/o6-event.png` });
await pa.getByRole('button', { name: '등록하기' }).click();
ok('first event saved', db.matches.length === 1 && db.matches[0].title === 'vs 송파FC' && db.matches[0].kind === 'match');
// invite
await pa.getByText('팀원을 초대해요').waitFor();
await pa.getByRole('status', { name: '합류코드' }).or(pa.getByLabel('합류코드')).waitFor();
ok('invite step shows the join link', await pa.getByText('/#/join/JOIN123456').isVisible());
await pa.screenshot({ path: `${out}/o7-invite.png` });
await pa.getByRole('button', { name: '다음', exact: true }).click();
await pa.getByText('홈 화면에 추가해 두세요').waitFor();
await pa.screenshot({ path: `${out}/o8-install.png` });
await pa.getByRole('button', { name: '다음', exact: true }).click();
await pa.getByText('준비가 끝났어요!').waitFor();
await pa.getByRole('button', { name: '구단 홈으로' }).click();
// the admin has no player profile and is not asked for one
await pa.getByText('한강 FC').first().waitFor();
ok('lands on the club home after the wizard', !(await pa.url()).includes('setup'));
await pa.screenshot({ path: `${out}/o9-home.png` });
// the wizard can be reopened from club management
await pa.goto(base + 'admin#/settings');
await pa.getByRole('link', { name: '마법사 열기' }).click();
await pa.getByText('구단 이름을 정해 주세요').waitFor();
ok('wizard reopens from club management', true);

// ───── 2. a teammate taps the invite link, signs up, joins automatically, picks a name
const B = await mk();
installFake(B.ctx, HOST, fake);
const pb = B.page;
await pb.goto(base + '#/join/join123456');
await pb.getByText('초대 링크로 들어오셨어요').waitFor();
await signUp(pb, 'kim@team.dev', 'another-pass-1');
await pb.locator('.home-top').waitFor();
ok('invite link joined as a player without typing a code', db.members.length === 2 && db.members[1].role === 'player');
ok('and is not asked who they are', (await pb.getByText('나는 누구인가요?').count()) === 0);
await pb.goto(base + '#/me');
await pb.screenshot({ path: `${out}/o10-pick.png` });
await pb.getByRole('button', { name: /김철수/ }).click();
await pb.waitForTimeout(300);
ok('teammate linked to their player profile', db.members[1].player_id === db.players.find(p => p.name === '김철수').id);
ok('join link no longer in the address bar', !(await pb.url()).includes('join'));

// ───── 3. wrong / stale link falls back to a typed code with the error shown
const C = await mk();
installFake(C.ctx, HOST, fake);
const pc = C.page;
await pc.goto(base + '#/join/WRONGCODE1');
await signUp(pc, 'lee@team.dev', 'third-pass-123');
await pc.getByText('합류코드를 입력해 주세요').waitFor();
ok('bad invite shows an error and a manual field', await pc.getByRole('alert').isVisible());
await pc.getByLabel('합류코드').fill('join123456');
await pc.getByRole('button', { name: '합류하기' }).click();
await pc.locator('.home-top').waitFor();
ok('manual code works as fallback', db.members.length === 3);

// ───── 4. the setup link is single-use: a second admin attempt is refused
const D = await mk();
installFake(D.ctx, HOST, fake);
const pd = D.page;
await pd.goto(base + '#/setup/ADMIN12345');
await signUp(pd, 'sneaky@team.dev', 'fourth-pass-12');
await pd.getByText('설정 코드를 입력해 주세요').waitFor();
ok('used setup link is refused', await pd.getByRole('alert').isVisible() && db.members.length === 3);

// ───── 5. returning user signs in with the short flow
const E = await mk();
installFake(E.ctx, HOST, fake);
await E.page.goto(base);
await signIn(E.page, 'kim@team.dev', 'another-pass-1');
await E.page.getByText('한강 FC').first().waitFor();
ok('returning teammate signs in in two short steps', true);

console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no console errors');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
await b.close();
process.exit(fails || errors.length ? 1 : 0);
