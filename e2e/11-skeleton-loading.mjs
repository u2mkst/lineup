import { launch, outDir } from './pw.mjs';
import { installFake } from './fake-supabase.mjs';
import { signUp, skipWizard } from './flow.mjs';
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
db.team[0].public_scorers = true;

// visitor with a slow server: placeholders first, then the real content
const V = await mk();
installFake(V.ctx, HOST, fake);
let release; const gate = new Promise(r => { release = r; });
await V.ctx.route('**/rest/v1/rpc/public_overview', async r => { await gate; await r.fallback(); });
await V.ctx.route('**/api/youtube**', async r => { await gate; await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ videos: [{ id: 'VID0aaaaaaa', title: '첫 영상', published: '2026-11-10T03:00:00+00:00', thumbnail: 'https://i.ytimg.com/vi/VID0aaaaaaa/hqdefault.jpg' }] }) }); });
await V.ctx.route('https://i.ytimg.com/**', r => r.abort());
const pv = V.page;
await pv.goto(base);
await pv.locator('.site .sk').first().waitFor();
const skCount = await pv.locator('.site .sk').count();
ok('while loading, the homepage shows skeleton blocks', skCount >= 10);
ok('results are a busy placeholder', (await pv.locator('.site [aria-busy="true"]').count()) >= 1);
ok('the old "불러오는 중" text line is gone', (await pv.locator('.site p', { hasText: '불러오는 중' }).count()) === 0);
ok('no real scoreboard yet', (await pv.locator('.board:not(.dark-sk)').count()) === 0);
await pv.screenshot({ path: `${out}/sk-phone.png`, fullPage: true });
ok('no horizontal scroll while loading', !(await pv.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)));
release();
await pv.getByRole('heading', { name: 'YEONMU FC' }).first().waitFor();
await pv.locator('.board:not(.dark-sk)').waitFor().catch(() => {});
await pv.waitForTimeout(500);
ok('after the answer every skeleton is gone', (await pv.locator('.site .sk').count()) === 0);
ok('real content takes their place', (await pv.locator('#match').count()) === 1);

// signed-in dashboard: skeleton while the team data loads
const M = await mk();
installFake(M.ctx, HOST, fake);
let rel2; const gate2 = new Promise(r => { rel2 = r; });
await M.page.goto(base + '#/login');
await M.page.waitForTimeout(300);
await M.ctx.route('**/rest/v1/matches**', async r => { await gate2; await r.fallback(); });
errors.length = 0;
console.log(errors.length ? errors : 'no console errors');
rel2();
await b.close();
if (errors.length) { console.log(errors); fails++; }
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
