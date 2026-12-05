import { launch, outDir } from './pw.mjs';
import { installFake } from './fake-supabase.mjs';
import { signUp, skipWizard } from './flow.mjs';
const out = outDir();
const HOST = 'https://fake.supabase.test';
const b = await launch();
const errors = [];
let fails = 0;
const ok = (name, cond) => { if (!cond) fails++; console.log(cond ? 'PASS' : 'FAIL', name); };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const stubExternal = async ctx => {
  await ctx.route('https://i.ytimg.com/**', r => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  await ctx.route('https://www.youtube-nocookie.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>YT PLAYER</body></html>' }));
  await ctx.route('https://www.instagram.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>IG POST</body></html>' }));
};
const mk = async (vp = { width: 390, height: 844 }) => {
  const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 1 });
  await stubExternal(ctx);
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

const yr = new Date().getFullYear();
const d = (m, day) => new Date(Date.UTC(yr, m, day, 10)).toISOString();
const m = (id, opp, kick, status, us, o, venue) => db.matches.push({ id, kind: 'match', title: `vs ${opp}`, opponent: opp, kickoff: kick, venue, notes: 'SECRET', status, our_score: us, opp_score: o, quarters: [], potm_player_id: null, vote_deadline: null, tactic_id: null });
m('11111111-0000-4000-8000-000000000001', '송파FC', d(0, 10), 'finished', 3, 1, '연무체육공원');
m('11111111-0000-4000-8000-000000000002', '상현중', d(1, 14), 'finished', 7, 5, '상현레스피아');
m('11111111-0000-4000-8000-000000000003', '서초FC', new Date(Date.now() + 5 * 86400e3).toISOString(), 'scheduled', null, null, '서초구장');

// ───── admin: channels card
await pa.goto(base + 'admin#/settings');
await pa.getByLabel('인스타그램 계정').waitFor();
await pa.getByLabel('인스타그램 계정').fill('@suwonyeonmufc_u13');
await pa.getByLabel('유튜브 계정').fill('yeonmufc');
await pa.getByLabel('인스타그램 게시물 링크').fill('https://www.instagram.com/suwonyeonmufc_u13/p/Df38_YeRBT5/\nhttps://www.instagram.com/reel/DfMN2DryaIk/?igsh=x\nhttps://example.com/not-instagram\nDel2QmfynLB');
await pa.getByText(/게시물 3개 · 읽을 수 없는 줄 1개/).waitFor();
ok('admin sees how many posts were understood and what was not', true);
await pa.getByRole('button', { name: '채널 저장' }).click();
await pa.waitForTimeout(400);
ok('handles and post codes saved (the @ and link noise removed)', db.team[0].instagram_handle === 'suwonyeonmufc_u13' && db.team[0].youtube_handle === 'yeonmufc' && db.team[0].instagram_posts.join() === 'Df38_YeRBT5,DfMN2DryaIk,Del2QmfynLB');
await pa.getByLabel('인스타그램 게시물 링크').fill('https://www.instagram.com/p/AAAAAAA1/\nhttps://www.instagram.com/p/AAAAAAA2/\nhttps://www.instagram.com/p/AAAAAAA3/\nhttps://www.instagram.com/p/AAAAAAA4/\nhttps://www.instagram.com/p/AAAAAAA5/\nhttps://www.instagram.com/p/AAAAAAA6/\nhttps://www.instagram.com/p/AAAAAAA7/');
await pa.getByText(/6개까지만 써요/).waitFor();
ok('more than six posts: tells the admin only the first six are used', true);
await pa.screenshot({ path: `${out}/m1-admin-channels.png` });
await pa.getByLabel('인스타그램 게시물 링크').fill('https://www.instagram.com/suwonyeonmufc_u13/p/Df38_YeRBT5/\nhttps://www.instagram.com/reel/DfMN2DryaIk/\nDel2QmfynLB');
ok('going back to the saved list leaves nothing to save', await pa.getByRole('button', { name: '채널 저장' }).isDisabled());

// ───── visitor: YouTube served by /api/youtube (mocked), Instagram by embeds
const V = await mk();
installFake(V.ctx, HOST, fake);
const calls = [];
await V.ctx.route('**/api/youtube**', r => { calls.push(r.request().url()); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ channelId: 'UCabcdefghijklmnopqrstuv', channelTitle: '연무FC', videos: Array.from({ length: 6 }, (_, i) => ({ id: `VID${i}aaaaaaa`, title: `영상 ${i + 1} 하이라이트`, published: `2026-11-${10 + i}T03:00:00+00:00`, thumbnail: `https://i.ytimg.com/vi/VID${i}aaaaaaa/hqdefault.jpg` })) }) }); });
const pv = V.page;
await pv.goto(base + 'info/media');
await pv.locator('#media').waitFor();
await pv.getByRole('heading', { name: '영상 1 하이라이트' }).waitFor();
ok('YouTube is asked for the saved handle', calls.some(u => u.includes('handle=yeonmufc')));
ok('the newest video is the big one and the list shows all six', (await pv.locator('.yt-list li').count()) === 6 && (await pv.locator('.yt-title').innerText()) === '영상 1 하이라이트');
ok('nothing from YouTube loads until play is pressed (no player iframe yet)', (await pv.locator('iframe[src*="youtube"]').count()) === 0);
await pv.getByRole('button', { name: '영상 3 하이라이트 재생' }).click();
await pv.locator('iframe[src*="youtube-nocookie.com/embed/VID2aaaaaaa"]').waitFor();
ok('choosing a thumbnail plays that video in the privacy-friendly player', (await pv.locator('.yt-title').innerText()) === '영상 3 하이라이트');

// scoreboard in the hero (home page)
await pv.goto(base);
await pv.locator('.board').waitFor();
const board = (await pv.locator('.board').innerText()).replace(/\s+/g, ' ');
ok('hero scoreboard: latest match with score, opponent, venue', /상현중/.test(board) && /7\s*:\s*5/.test(board.replace(/ /g, '')) && /상현레스피아/.test(board) && /WIN/.test(board));
ok('next match panel shows the coming match', /서초FC/.test(await pv.locator('.next-panel').innerText()));
const text = await pv.locator('.site').innerText();
ok('no private data on the page', !/SECRET/.test(text) && !text.includes('김태완'));

// Instagram embeds load when scrolled into view (media page)
await pv.goto(base + 'info/media');
await pv.locator('#instagram').scrollIntoViewIfNeeded();
await pv.locator('iframe[src*="instagram.com/p/Df38_YeRBT5/embed"]').waitFor();
ok('Instagram posts use the official embed, newest first', (await pv.locator('.ig-card iframe').count()) >= 1 && (await pv.locator('.ig-card iframe').first().getAttribute('src')) === 'https://www.instagram.com/p/Df38_YeRBT5/embed/');
ok('each post also has an open-on-Instagram link', (await pv.locator('.ig-open').first().getAttribute('href')) === 'https://www.instagram.com/p/Df38_YeRBT5/');
await pv.screenshot({ path: `${out}/m2-phone.png`, fullPage: true });
ok('no horizontal page scroll on the phone', !(await pv.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)));

// desktop
const D = await mk({ width: 1280, height: 900 });
installFake(D.ctx, HOST, fake);
await D.ctx.route('**/api/youtube**', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ videos: Array.from({ length: 5 }, (_, i) => ({ id: `DSK${i}aaaaaaa`, title: `데스크톱 영상 ${i + 1}`, published: '2026-11-18T03:00:00+00:00', thumbnail: `https://i.ytimg.com/vi/DSK${i}aaaaaaa/hqdefault.jpg` })) }) }));
await D.page.goto(base + 'info/media');
await D.page.getByRole('heading', { name: '데스크톱 영상 1' }).waitFor();
await D.page.locator('#instagram').scrollIntoViewIfNeeded();
await D.page.waitForTimeout(600);
await D.page.screenshot({ path: `${out}/m3-desktop.png`, fullPage: true });
ok('no horizontal scroll on desktop', !(await D.page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)));

// when the feed is unavailable: a plain link, not a broken box
const F = await mk();
installFake(F.ctx, HOST, fake);
await F.ctx.route('**/api/youtube**', r => r.fulfill({ status: 502, contentType: 'application/json', body: '{"error":"unreachable"}' }));
await F.page.goto(base + 'info/media');
await F.page.getByRole('link', { name: /유튜브 채널에서 영상 보기/ }).waitFor();
ok('YouTube failure falls back to a link to the channel', (await F.page.getByRole('link', { name: /유튜브 채널에서 영상 보기/ }).getAttribute('href')) === 'https://www.youtube.com/@yeonmufc');
await F.page.goto(base);
await F.page.locator('.board').waitFor();
ok('and the rest of the page still works', (await F.page.locator('.board').count()) === 1);

// no posts picked: a link card instead of embeds
db.team[0].instagram_posts = [];
await F.page.goto(base + 'info/media');
await F.page.getByRole('link', { name: /인스타그램에서 소식 보기/ }).waitFor();
ok('no posts selected → Instagram link card, no embeds', (await F.page.locator('.ig-card').count()) === 0 && (await F.page.getByRole('link', { name: /인스타그램에서 소식 보기/ }).getAttribute('href')) === 'https://www.instagram.com/suwonyeonmufc_u13/');

// switching the homepage off hides the posts too
db.team[0].instagram_posts = ['Df38_YeRBT5'];
db.team[0].public_page = false;
await F.page.goto(base + 'info/media');
await F.page.getByText('지금은 공개 정보를 보여주지 않아요').waitFor();
ok('with the homepage off, no Instagram posts are embedded', (await F.page.locator('.ig-card').count()) === 0);
db.team[0].public_page = true;

// members: the dashboard cards follow the saved handles
await pa.goto(base + '#/');
await pa.locator('.home-top').waitFor();
await pa.getByRole('link', { name: /Instagram/ }).first().waitFor();
ok('member dashboard links use the saved Instagram account', (await pa.getByRole('link', { name: /Instagram/ }).first().getAttribute('href')) === 'https://www.instagram.com/suwonyeonmufc_u13/');

console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no console errors');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
await b.close();
process.exit(fails || errors.length ? 1 : 0);
