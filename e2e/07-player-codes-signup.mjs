import { launch, outDir } from './pw.mjs';
import { installFake } from './fake-supabase.mjs';
import { enter, signIn, signUp, skipWizard } from './flow.mjs';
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
const codeOf = name => db.player_codes.find(c => c.player_id === db.players.find(p => p.name === name).id);
const join = async (ctx) => { installFake(ctx, HOST, fake); };

// admin via the setup link
await pa.goto(base + '#/setup/admin12345');
await signUp(pa, 'coach@team.dev', 'correct-horse-9');
await skipWizard(pa, '연무FC');
await pa.locator('.home-top').waitFor();

// ───── the admin sees one code per player
await pa.goto(base + 'admin#/codes');
await pa.getByRole('heading', { name: '선수 코드' }).waitFor();
await pa.getByText('가입 0/6').waitFor();
ok('every player has a code on the admin page', (await pa.locator('.code-row').count()) === 6 && (await pa.locator('.code-val').first().innerText()).length === 8);
ok('warns to send codes individually', await pa.getByText('해당 선수에게만').isVisible());
await pa.screenshot({ path: `${out}/c1-admin-codes.png` });
await pa.goto(base + 'admin#/');
await pa.getByText('아직 가입하지 않은 선수').waitFor();
ok('overview to-do counts players who have not joined', /6\s*아직 가입하지 않은 선수/.test((await pa.locator('.todo-list').innerText()).replace(/\n/g, ' ')));

// ───── player 1: starts from the plain first screen
const P1 = await mk(); await join(P1.ctx);
const p1 = P1.page;
await p1.goto(base);
await enter(p1);
await p1.getByRole('button', { name: '선수 코드로 시작하기' }).click();
await p1.getByLabel('선수 코드').fill('zzzz9999');
await p1.getByRole('button', { name: '다음' }).click();
await p1.getByText('코드가 맞지 않아요').waitFor();
ok('a wrong code is refused with a clear message', true);
await p1.getByLabel('선수 코드').fill(codeOf('김하민').code.toLowerCase());
ok('code field upper-cases what is typed', (await p1.getByLabel('선수 코드').inputValue()) === codeOf('김하민').code);
await p1.getByRole('button', { name: '다음' }).click();
await p1.getByText('김하민 선수가 맞나요?').waitFor();
await p1.screenshot({ path: `${out}/c2-who.png` });
await p1.getByRole('button', { name: '네, 맞아요' }).click();
await p1.getByLabel('아이디', { exact: true }).fill('Ha Min!');
ok('invalid ID keeps the button disabled', await p1.getByRole('button', { name: '다음' }).isDisabled());
await p1.getByLabel('아이디', { exact: true }).fill('HaMin');
await p1.getByRole('button', { name: '다음' }).click();
await p1.getByLabel('비밀번호', { exact: true }).fill('123');
ok('short password keeps the button disabled', await p1.getByRole('button', { name: '시작하기' }).isDisabled());
await p1.getByLabel('비밀번호', { exact: true }).fill('hamin-pw1');
await p1.screenshot({ path: `${out}/c3-password.png` });
await p1.getByRole('button', { name: '시작하기' }).click();
await p1.locator('.home-top').waitFor();
const hamin = db.members.find(m => m.player_id === db.players.find(p => p.name === '김하민').id);
ok('account created as a player linked to that player, no e-mail typed', hamin && hamin.role === 'player');
ok('the ID was lower-cased and stored with the code', codeOf('김하민').username === 'hamin' && !!codeOf('김하민').used_at);
ok('lands on the home with no "who are you" step', (await p1.getByText('나는 누구인가요?').count()) === 0);
ok('the internal login e-mail is derived from the ID', [...fake.users.keys()].includes('hamin@lineup-jade-xi.vercel.app'));

// ───── stays signed in
await p1.reload();
await p1.locator('.home-top').waitFor();
ok('still signed in after a reload (auto-login)', true);
const stored = await p1.evaluate(() => Object.keys(localStorage).some(k => /auth-token/.test(k)));
ok('session is persisted on the device', stored);
await P1.ctx.close();

// ───── a used code cannot be reused
const P2 = await mk(); await join(P2.ctx);
await P2.page.goto(base);
await enter(P2.page);
await P2.page.getByRole('button', { name: '선수 코드로 시작하기' }).click();
await P2.page.getByLabel('선수 코드').fill(codeOf('김하민').code);
await P2.page.getByRole('button', { name: '다음' }).click();
await P2.page.getByText('이미 사용한 코드예요').waitFor();
ok('a used code is refused', true);

// ───── player 2: arrives through the personal link, ID taken first, then another
const P3 = await mk(); await join(P3.ctx);
const p3 = P3.page;
await p3.goto(base + '#/code/' + codeOf('김태완').code);
await p3.getByLabel('선수 코드').waitFor();
ok('the link fills in the code', (await p3.getByLabel('선수 코드').inputValue()) === codeOf('김태완').code);
await p3.getByRole('button', { name: '다음' }).click();
await p3.getByText('김태완 선수가 맞나요?').waitFor();
await p3.getByRole('button', { name: '네, 맞아요' }).click();
await p3.getByLabel('아이디', { exact: true }).fill('hamin');
await p3.getByRole('button', { name: '다음' }).click();
await p3.getByLabel('비밀번호', { exact: true }).fill('taewan-pw1');
await p3.getByRole('button', { name: '시작하기' }).click();
await p3.getByText('이미 쓰고 있는 아이디예요').waitFor();
ok('a taken ID sends the player back to choose another', await p3.getByLabel('아이디', { exact: true }).isVisible());
ok('and the code is still usable', !codeOf('김태완').used_at);
await p3.getByLabel('아이디', { exact: true }).fill('taewan');
await p3.getByRole('button', { name: '다음' }).click();
await p3.getByLabel('비밀번호', { exact: true }).fill('taewan-pw1');
await p3.getByRole('button', { name: '시작하기' }).click();
await p3.locator('.home-top').waitFor();
ok('second player joined', db.members.filter(m => m.role === 'player').length === 2);
ok('address bar no longer carries the code', !p3.url().includes('/code/'));
await P3.ctx.close();

// ───── login with the ID, wrong password, and staff e-mail still work
const P4 = await mk(); await join(P4.ctx);
const p4 = P4.page;
await p4.goto(base);
await signIn(p4, 'hamin', 'wrong-pass');
await p4.getByText('아이디(이메일) 또는 비밀번호가 맞지 않아요').waitFor();
ok('wrong password is explained', true);
await p4.getByRole('button', { name: '이전' }).click();
await p4.getByLabel('아이디', { exact: true }).fill('HAMIN');
await p4.getByRole('button', { name: '다음' }).click();
await p4.getByLabel('비밀번호', { exact: true }).fill('hamin-pw1');
await p4.getByRole('button', { name: '로그인' }).click();
await p4.locator('.home-top').waitFor();
ok('ID login (case-insensitive) works', true);
await P4.ctx.close();
const P5 = await mk(); await join(P5.ctx);
await P5.page.goto(base);
await signIn(P5.page, 'coach@team.dev', 'correct-horse-9');
await P5.page.locator('.home-top').waitFor();
ok('staff can still sign in with their e-mail', true);
ok('and land straight on the home, never asked to pick a player', (await P5.page.getByText('나는 누구인가요?').count()) === 0 && (await P5.page.getByText('선수로 뛰지 않아요').count()) === 0);
await P5.ctx.close();

// ───── a player cannot read the codes
const P6 = await mk(); await join(P6.ctx);
await P6.page.goto(base);
await signIn(P6.page, 'taewan', 'taewan-pw1');
await P6.page.locator('.home-top').waitFor();
const leak = await P6.page.evaluate(async host => {
  const key = Object.keys(localStorage).find(k => /auth-token/.test(k));
  const tok = JSON.parse(localStorage.getItem(key)).access_token;
  const r = await fetch(`${host}/rest/v1/player_codes?select=*`, { headers: { apikey: 'x', Authorization: `Bearer ${tok}` } });
  const j = await r.json();
  const rp = await fetch(`${host}/rest/v1/rpc/reissue_player_code`, { method: 'POST', headers: { apikey: 'x', Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ pid: 'p1' }) });
  return { rows: Array.isArray(j) ? j.length : -1, reissue: rp.status };
}, HOST);
ok('a player reads zero codes', leak.rows === 0);
ok('a player cannot re-issue codes', leak.reissue >= 400);
await P6.ctx.close();

// ───── forgotten password: the coach re-issues the code, the player picks a new password
await pa.goto(base + 'admin#/codes');
await pa.getByText('가입 2/6').waitFor();
const row = pa.locator('.code-row', { hasText: '김하민' });
ok('admin sees who joined and with which ID', (await row.innerText()).includes('hamin'));
await pa.screenshot({ path: `${out}/c4-admin-after.png` });
await row.getByRole('button', { name: '비밀번호 재설정 코드' }).click();
await pa.waitForTimeout(500);
const fresh = codeOf('김하민');
ok('a new one-time code exists for the existing account', !fresh.used_at && fresh.claimed_by);
const P7 = await mk(); await join(P7.ctx);
const p7 = P7.page;
await p7.goto(base + '#/code/' + fresh.code);
await p7.getByRole('button', { name: '다음' }).click();
await p7.getByText('김하민 선수가 맞나요?').waitFor();
ok('recovery says it resets the password of the existing ID', await p7.getByText('비밀번호를 새로 정해요').isVisible());
await p7.getByRole('button', { name: '네, 맞아요' }).click();
await p7.getByLabel('비밀번호', { exact: true }).fill('brand-new-pw');
await p7.getByRole('button', { name: '시작하기' }).click();
await p7.locator('.home-top').waitFor();
ok('signed in with the new password, still the same player', db.members.filter(m => m.player_id === fresh.player_id).length === 1);
await P7.ctx.close();
const P8 = await mk(); await join(P8.ctx);
await P8.page.goto(base);
await signIn(P8.page, 'hamin', 'hamin-pw1');
await P8.page.getByText('아이디(이메일) 또는 비밀번호가 맞지 않아요').waitFor();
ok('the old password no longer works', true);

console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no console errors');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
await b.close();
process.exit(fails || errors.length ? 1 : 0);
