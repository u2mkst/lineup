import { launch, outDir } from './pw.mjs';
import { signUp, skipWizard } from './flow.mjs';
import { installFake } from './fake-supabase.mjs';
const out = outDir();
const HOST = 'https://fake.supabase.test';
const b = await launch();
const errors = [];
const ok = (name, cond) => console.log(cond ? 'PASS' : 'FAIL', name);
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

// admin bootstrap
await pa.goto(base);
await signUp(pa, 'coach@team.dev', 'correct-horse-9');
await pa.getByRole('button', { name: '구단을 처음 만드는 사람이에요' }).click();
await pa.getByLabel('설정 코드').fill('ADMIN12345');
await pa.getByRole('button', { name: '관리자로 시작' }).click();
await skipWizard(pa);
await pa.locator('.home-top').waitFor();
ok('coach without a player profile can skip linking', db.members[0].player_id === null);

// a match to attach the line-up to
const soon = new Date(Date.now() + 3 * 86400e3).toISOString();
db.matches.push({ id: 'aaaaaaaa-0000-4000-8000-000000000001', kind: 'match', title: '주말 리그전', opponent: '송파FC', kickoff: soon, venue: null, notes: null, status: 'scheduled', our_score: null, opp_score: null, quarters: [], potm_player_id: null, vote_deadline: null, tactic_id: null });

// admin builds a tactic
await pa.getByRole('link', { name: '전술', exact: true }).click();
await pa.getByRole('button', { name: /새 전술/ }).click();
await pa.getByText('포지션별 자동 채우기').click();
await pa.waitForTimeout(1900);
ok('admin tactic autosaved to the server (private)', db.tactics.length === 1 && db.tactics[0].is_public === false);
await pa.getByRole('button', { name: '나만 보기' }).click();
await pa.waitForTimeout(1900);
ok('sharing with the team flips is_public', db.tactics[0].is_public === true);
await pa.getByRole('button', { name: '경기 연결' }).click();
await pa.getByText('주말 리그전').click();
await pa.getByText(/경기에 연결했어요/).waitFor();
ok('line-up linked to the match', db.matches[0].tactic_id === db.tactics[0].id);
await pa.getByRole('tab', { name: '전술' }).click();
await pa.screenshot({ path: `${out}/v8-editor.png` });
await pa.getByLabel('목록으로').click();

// a player joins and sees the shared tactic (and nothing else of the admin's)
const B = await mk();
installFake(B.ctx, HOST, fake);   // the second person talks to the same server
const pb = B.page;
await pb.goto(base);
await signUp(pb, 'kim@team.dev', 'correct-horse-9');
await pb.getByLabel('합류코드').fill(db.team_secret[0].join_code);
await pb.getByRole('button', { name: '합류하기' }).click();
await pb.locator('.home-top').waitFor();
await pb.goto(base + '#/me');
await pb.getByRole('button', { name: /김하민/ }).click();
await pb.waitForTimeout(300);
await pb.goto(base + '#/');
await pb.locator('.home-top').waitFor();
await pb.getByRole('link', { name: '전술', exact: true }).click();
await pb.getByText(/4-2-3-1/).first().waitFor();
ok('player sees the team-shared tactic', (await pb.locator('.tactic-row.link').count()) === 1);
ok('player has no sync (nothing of his was pushed)', db.tactics.every(t => t.owner_id === db.members[0].user_id));
await pb.locator('.tactic-row.link').click();
await pb.getByText('팀 공유 전술').waitFor();
await pb.getByRole('button', { name: '확인했어요' }).click();
await pb.getByText(/1명 확인: 김하민/).waitFor();
ok('player confirmed the tactic as himself', db.tactic_comments.some(c => c.kind === 'ack' && c.player_id === 'p8'));
await pb.getByLabel('댓글', { exact: true }).fill('수비 라인 올리는 타이밍 알려주세요');
await pb.getByRole('button', { name: '등록' }).click();
await pb.getByText('수비 라인 올리는 타이밍 알려주세요').waitFor();
ok('player commented', db.tactic_comments.some(c => c.kind === 'comment'));
await pb.screenshot({ path: `${out}/v8-shared.png`, fullPage: true });
await pb.getByRole('button', { name: '내 전술로 복사' }).click();
await pb.waitForURL(/#\/t\//);
await pb.getByLabel('목록으로').click();
await pb.getByRole('tab', { name: '내 복사본' }).click();
ok('copy lives on the player device only', (await pb.locator('.tactic-row').count()) >= 1 && db.tactics.length === 1);

// event page shows the line-up to the player
await pb.goto(base + '#/m/aaaaaaaa-0000-4000-8000-000000000001');
await pb.locator('.viewer svg.pitch').waitFor();
ok('player sees the line-up on the match page', true);
// admin un-shares -> player no longer sees it
await pa.getByRole('link', { name: '전술', exact: true }).click();
await pa.getByRole('tab', { name: '내 전술' }).click();
await pa.locator('.tactic-main').first().click();
await pa.getByRole('button', { name: '팀 공유 중' }).click();
await pa.waitForTimeout(1900);
ok('un-sharing hides it from the team', db.tactics[0].is_public === false);
await pb.reload();
await pb.getByText(/라인업이 비공개로 바뀌었어요|라인업이 아직/).waitFor();
ok('match page no longer shows a hidden line-up', (await pb.locator('.viewer').count()) === 0);
console.log('errors:', JSON.stringify(errors));
await b.close();
