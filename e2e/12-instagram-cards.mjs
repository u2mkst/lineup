import { launch, outDir } from './pw.mjs';
import { installFake } from './fake-supabase.mjs';
const out = outDir();
const HOST = 'https://fake.supabase.test';
const b = await launch();
const errors = []; let fails = 0;
const ok = (n, c) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', n); };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const mk = async vp => {
  const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 1 });
  await ctx.route('https://i.ytimg.com/**', r => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  await ctx.route('https://cdn.test/**', r => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  await ctx.route('https://www.instagram.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<html>IG</html>' }));
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
  return { ctx, page };
};
const base = 'http://localhost:4173/';
const posts = [
  { code: 'DgV7_IBzD6n', thumbnail: 'https://cdn.test/a.png', caption: '𝗡𝗢𝗧𝗜𝗖𝗘\n\n#연무중학교 #축구', takenAt: '2026-11-29T22:47:35.000Z', video: false },
  { code: 'DgPHwrFzNTQ', thumbnail: 'https://cdn.test/b.png', caption: '#태그만 있는 글\n본문 첫 줄은 여기', takenAt: '2026-11-27T05:00:00.000Z', video: true },
  ...Array.from({ length: 4 }, (_, i) => ({ code: `CODE00000${i}`, thumbnail: `https://cdn.test/c${i}.png`, caption: '', takenAt: '', video: false })),
];

// 1) feed works: photo cards, no iframes
const A = await mk({ width: 390, height: 844 });
const fake = installFake(A.ctx, HOST);
const { db } = fake;
db.team[0].instagram_handle = 'yeonmufc';
db.team[0].instagram_posts = ['Df38_YeRBT5'];
let asked = '';
await A.ctx.route('**/api/instagram**', r => { asked = r.request().url(); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ handle: 'yeonmufc', posts }) }); });
await A.page.goto(base + 'info/media');
await A.page.locator('.ig-grid a.ig-tile').first().waitFor();
ok('asks the function for the saved handle', asked.includes('handle=yeonmufc'));
ok('six photo cards, no Instagram iframes', (await A.page.locator('.ig-grid a.ig-tile').count()) === 6 && (await A.page.locator('#instagram iframe').count()) === 0);
ok('card title is the first caption line (not hashtags)', (await A.page.locator('.ig-tile strong').nth(0).innerText()) === '𝗡𝗢𝗧𝗜𝗖𝗘' && (await A.page.locator('.ig-tile strong').nth(1).innerText()) === '본문 첫 줄은 여기');
ok('caption-less post still gets a title', (await A.page.locator('.ig-tile strong').nth(2).innerText()) === '새 게시물');
ok('date shown, video badge on video', /^2026\.11\.(29|30)$/.test(await A.page.locator('.ig-tile small').nth(0).innerText()) && (await A.page.locator('.ig-badge').count()) === 1);
ok('card opens the post on Instagram', (await A.page.locator('.ig-grid a.ig-tile').first().getAttribute('href')) === 'https://www.instagram.com/p/DgV7_IBzD6n/');
ok('pictures sent without referrer', (await A.page.locator('.ig-photo img').first().getAttribute('referrerpolicy')) === 'no-referrer');
ok('"more on Instagram" link to the account', (await A.page.getByRole('link', { name: /인스타그램에서 더 보기/ }).getAttribute('href')) === 'https://www.instagram.com/yeonmufc/');
await A.page.locator('#instagram').scrollIntoViewIfNeeded();
await A.page.waitForTimeout(400);
await A.page.locator('#instagram').screenshot({ path: `${out}/ig-cards-phone.png` });
ok('no horizontal scroll', !(await A.page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)));

// 2) desktop look
const D = await mk({ width: 1280, height: 900 });
installFake(D.ctx, HOST, fake);
await D.ctx.route('**/api/instagram**', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ posts }) }));
await D.page.goto(base + 'info/media');
await D.page.locator('.ig-grid a.ig-tile').first().waitFor();
await D.page.waitForTimeout(400);
await D.page.locator('#instagram').screenshot({ path: `${out}/ig-cards-desktop.png` });

// 3) function down: falls back to the picked posts' own embeds
const F = await mk({ width: 390, height: 844 });
installFake(F.ctx, HOST, fake);
await F.ctx.route('**/api/instagram**', r => r.fulfill({ status: 502, contentType: 'application/json', body: '{"error":"unavailable"}' }));
await F.page.goto(base + 'info/media');
await F.page.locator('#instagram').scrollIntoViewIfNeeded();
await F.page.locator('iframe[src*="instagram.com/p/Df38_YeRBT5/embed"]').waitFor();
ok('function unavailable -> picked posts shown with Instagram embeds', (await F.page.locator('.ig-grid').count()) === 0);
db.team[0].instagram_posts = [];
await F.page.goto(base + 'info/media');
await F.page.getByRole('link', { name: /인스타그램에서 소식 보기/ }).waitFor();
ok('and with none picked -> a link card', true);

// 4) skeleton while the feed is slow
const S = await mk({ width: 390, height: 844 });
installFake(S.ctx, HOST, fake);
let go; const gate = new Promise(r => { go = r; });
await S.ctx.route('**/api/instagram**', async r => { await gate; await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ posts }) }); });
await S.page.goto(base + 'info/media');
await S.page.locator('#instagram .ig-grid .sk').first().waitFor();
ok('slow feed -> six skeleton tiles', (await S.page.locator('#instagram .ig-tile .sk-tile').count()) === 6);
go();
await S.page.locator('#instagram a.ig-tile').first().waitFor();
ok('skeletons replaced by cards', (await S.page.locator('#instagram .sk').count()) === 0);
await b.close();
if (errors.length) { console.log(errors); fails++; }
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
