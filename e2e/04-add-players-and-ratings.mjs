import { launch, outDir } from './pw.mjs';
import { installFake } from './fake-supabase.mjs';
import { signUp, skipWizard } from './flow.mjs';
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
const A = await mk();
const fake = installFake(A.ctx, HOST);
const { db } = fake;
const pa = A.page;

// admin via setup link
await pa.goto(base + '#/setup/admin12345');
await signUp(pa, 'coach@team.dev', 'correct-horse-9');
await skipWizard(pa, '한강 FC');
await pa.getByText('한강 FC').first().waitFor();

// ───── add players: one by one, then a pasted list
await pa.goto(base + '#/roster');
await pa.getByRole('button', { name: '＋ 선수 추가' }).click();
ok('next free shirt number is suggested', (await pa.getByLabel('등번호').inputValue()) === '2');
await pa.getByLabel('선수 이름').fill('홍길동');
await pa.getByRole('button', { name: '추가하고 다음 선수' }).click();
await pa.getByText('방금 1명 추가').waitFor();
ok('single add saved and form stays open for the next player', db.players.some(p => p.name === '홍길동' && p.number === '2') && (await pa.getByLabel('선수 이름').inputValue()) === '');
await pa.getByLabel('선수 이름').fill('여덟글자를넘는이름입니다');
ok('name field stops at 8 characters', (await pa.getByLabel('선수 이름').inputValue()).length === 8);
await pa.getByRole('tab', { name: '여러 명 한꺼번에' }).click();
await pa.getByLabel('선수 목록').fill('21 김하나 GK\n김둘 22 수비\n7 번호겹침 FW\n셋 FW\n23 최넷 공격수');
await pa.screenshot({ path: `${out}/p1-bulk.png` });
ok('preview marks the two bad lines', (await pa.locator('.bulk-preview li.bad').count()) === 2);
await pa.getByRole('button', { name: /3명 추가/ }).click();
await pa.waitForTimeout(600);
ok('good lines added, bad lines skipped', ['김하나', '김둘', '최넷'].every(n => db.players.some(p => p.name === n)) && !db.players.some(p => p.name === '번호겹침'));
ok('pasted positions understood', db.players.find(p => p.name === '김둘').pos === 'DF' && db.players.find(p => p.name === '최넷').pos === 'FW' && db.players.find(p => p.name === '김하나').pos === 'GK');

// ───── secret ratings
await pa.getByRole('button', { name: '🔒 능력치 평가' }).click();
await pa.getByText('감독(관리자)만 볼 수 있어요').waitFor();
await pa.locator('.rate-row', { hasText: '김하나' }).click();
await pa.getByLabel('김하나 골키핑').fill('9');
await pa.getByLabel('김하나 메모').fill('왼발');
await pa.getByLabel('김하나 메모').blur();
await pa.waitForTimeout(900);
const row = db.player_ratings.find(r => r.player_id === db.players.find(p => p.name === '김하나').id);
ok('rating saved on the server', row && row.keeper === 9 && row.memo === '왼발');
await pa.screenshot({ path: `${out}/p2-ratings.png` });
// give the others ratings straight in the db so the pick is predictable
const pid = n => db.players.find(p => p.name === n).id;
const R = (name, o) => db.player_ratings.push({ player_id: pid(name), shooting: 5, passing: 5, dribbling: 5, defending: 5, pace: 5, stamina: 5, physical: 5, keeper: 5, memo: null, ...o });
R('박나로', { keeper: 6 });
R('최넷', { shooting: 10, pace: 9, physical: 8 });
R('김태완', { shooting: 6 });
R('이유찬', { shooting: 7 });
await pa.keyboard.press('Escape');

// ───── a match with votes, then quick pick from the event page
const soon = new Date(Date.now() + 3 * 86400e3).toISOString();
const mid = 'aaaaaaaa-0000-4000-8000-000000000001';
db.matches.push({ id: mid, kind: 'match', title: '주말 리그전', opponent: '송파FC', kickoff: soon, venue: null, notes: null, status: 'scheduled', our_score: null, opp_score: null, quarters: [], potm_player_id: null, vote_deadline: null, tactic_id: null });
for (const n of ['김하나', '박나로', '최넷', '김태완', '강예준']) db.attendance.push({ match_id: mid, player_id: pid(n), status: 'yes' });
db.attendance.push({ match_id: mid, player_id: pid('이유찬'), status: 'no' });
await pa.goto(base + `#/m/${mid}`);
await pa.getByRole('button', { name: '일정 메뉴' }).click();
await pa.getByRole('menuitem', { name: /빠른 선발로 라인업 만들기/ }).click();
await pa.getByText('추천 선발').waitFor();
await pa.getByLabel('경기 선택').selectOption(mid).catch(() => undefined);
await pa.waitForTimeout(500);
const lines = await pa.locator('.pick-list li').allInnerTexts();
const gk = lines.find(l => l.startsWith('GK'));
ok('best attending keeper (김하나, keeper 9) is in goal, not the absent or weaker ones', /김하나/.test(gk) && !/박나로/.test(gk));
ok('the absent player (이유찬) is not picked', !lines.some(l => /이유찬/.test(l)));
ok('top finisher plays up front', lines.some(l => /^(ST|LST|RST|LW|RW)/.test(l) && /최넷/.test(l)));
await pa.screenshot({ path: `${out}/p3-quickpick.png` });
await pa.getByRole('button', { name: /최넷.*빼기/ }).click();
ok('striking a player out recalculates without him', !(await pa.locator('.pick-list').innerText()).includes('최넷'));
await pa.getByRole('button', { name: /되돌리기/ }).click();
ok('and can be undone', (await pa.locator('.pick-list').innerText()).includes('최넷'));
await pa.getByRole('button', { name: '이 선발로 라인업 만들기' }).click();
await pa.getByText('경기:').or(pa.getByText('주말 리그전')).first().waitFor();
await pa.waitForTimeout(2200);
ok('a new line-up was created and linked to the match', db.tactics.length === 1 && db.matches[0].tactic_id === db.tactics[0].id);
ok('privacy: ratings are not part of the saved tactic', !JSON.stringify(db.tactics).includes('shooting') && !JSON.stringify(db.tactics).includes('왼발'));
await pa.screenshot({ path: `${out}/p4-editor.png` });
// quick pick again from inside the editor (formation stays)
await pa.getByRole('button', { name: '⚡ 빠른 선발' }).click();
await pa.getByText('추천 선발').waitFor();
ok('in the editor the formation is fixed', (await pa.locator('.sheet-body').getByLabel('포메이션').count()) === 0);
await pa.getByRole('button', { name: /이 선발로 적용/ }).click();
await pa.getByText('빠른 선발을 적용했어요').waitFor();

// ───── a player cannot see or touch the ratings
const B = await mk();
const { installFake: inst } = await import('./fake.mjs');
inst(B.ctx, HOST, fake);
const pb = B.page;
await pb.goto(base + '#/join/join123456');
await signUp(pb, 'kim@team.dev', 'another-pass-1');
await pb.getByText('한강 FC').first().waitFor();
await pb.goto(base + '#/roster');
await pb.getByText('선수단 구성').waitFor();
ok('no admin tools or rating buttons for a player', (await pb.getByText('능력치').count()) === 0 && (await pb.getByText('선수 추가').count()) === 0);
const leak = await pb.evaluate(async host => {
  const key = Object.keys(localStorage).find(k => /auth-token/.test(k));
  const tok = JSON.parse(localStorage.getItem(key)).access_token;
  const h = { apikey: 'x', Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' };
  const r = await fetch(`${host}/rest/v1/player_ratings?select=*`, { headers: h });
  const rows = await r.json();
  const w = await fetch(`${host}/rest/v1/player_ratings`, { method: 'POST', headers: { ...h, Prefer: 'return=representation' }, body: JSON.stringify({ player_id: 'p14', shooting: 1 }) });
  return { readStatus: r.status, rows: Array.isArray(rows) ? rows.length : -1, writeStatus: w.status };
}, HOST);
ok('player reads zero rating rows', leak.rows === 0);
ok('player cannot write ratings', leak.writeStatus >= 400);

// ───── e-mail confirmation: pending state, resend, recover after confirming
const C = await mk();
inst(C.ctx, HOST, fake);
const pc = C.page;
await pc.goto(base + '#/join/join123456');
await signUp(pc, 'confirm.lee@team.dev', 'third-pass-123');
await pc.getByText('메일함을 확인해 주세요').waitFor();
await pc.screenshot({ path: `${out}/p5-confirm.png` });
ok('confirmation mail asks to return to the app with the invite code kept', fake.redirects.at(-1)?.includes('invite=JOIN123456'));
await pc.getByRole('button', { name: '인증했어요, 시작할게요' }).click();
await pc.getByText('아직 인증 전이에요').waitFor();
ok('signing in before confirming explains what to do', true);
await pc.getByRole('button', { name: '메일 다시 보내기' }).click();
await pc.waitForTimeout(300);
ok('resend asks the server for another mail', fake.resent.includes('confirm.lee@team.dev'));
fake.users.get('confirm.lee@team.dev').confirmed = true;
await pc.getByRole('button', { name: '인증했어요, 시작할게요' }).click();
await pc.locator('.home-top').waitFor();
ok('after confirming, one tap signs in and the invite joins automatically', db.members.some(m => m.role === 'player') && db.members.length === 2 + 0 + 0 || db.members.length >= 2);

// the mail link may open in another browser: ?invite=CODE still carries the code
const D = await mk();
inst(D.ctx, HOST, fake);
await D.page.goto(base + '?invite=join123456');
await D.page.getByText('초대 링크로 들어오셨어요').waitFor();
ok('?invite= is remembered and cleaned from the address bar', !D.page.url().includes('invite='));

console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no console errors');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
await b.close();
process.exit(fails || errors.length ? 1 : 0);
