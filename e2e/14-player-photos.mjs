import { launch, outDir } from './pw.mjs';
import { installFake } from './fake-supabase.mjs';
import { signUp, skipWizard } from './flow.mjs';
const out = outDir();
const HOST = 'https://fake.supabase.test';
const b = await launch();
const errors = []; let fails = 0;
const ok = (n, c) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', n); };
const mk = async vp => {
  const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push('console: ' + m.text()));
  page.on('dialog', d => d.accept());
  return { ctx, page };
};
// real image files, made in the browser: a wide 1600x900 "photo" and a 700x240 "signature" on white
const A = await mk({ width: 1280, height: 900 });
const fake = installFake(A.ctx, HOST);
const { db } = fake;
const png = async (w, h, draw) => Buffer.from(await A.page.evaluate(async ([w, h, draw]) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = draw; g.fillRect(w * 0.3, 0, w * 0.4, h);
  const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  const buf = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (const x of buf) s += String.fromCharCode(x); return btoa(s);
}, [w, h, draw]), 'base64');
const jpegSize = buf => { // width/height from the JPEG start-of-frame marker inside the upload body
  const i = buf.indexOf(Buffer.from([0xff, 0xd8])); let p = i + 2;
  while (p < buf.length) { if (buf[p] !== 0xff) { p++; continue; } const t = buf[p + 1]; if (t === 0xc0 || t === 0xc2) return { h: buf.readUInt16BE(p + 5), w: buf.readUInt16BE(p + 7) }; p += 2 + buf.readUInt16BE(p + 2); }
  return null;
};

await A.page.goto('http://localhost:4173/#/setup/admin12345');
await signUp(A.page, 'coach@team.dev', 'correct-horse-9');
await skipWizard(A.page, 'YEONMU FC');
await A.page.locator('.home-top').waitFor();
db.team[0].public_roster = true;
const base = 'http://localhost:4173/';
const pa = A.page;
await pa.goto(base + 'admin#/photos');
await pa.getByRole('heading', { name: '선수 사진·싸인' }).waitFor();
ok('admin nav has the new section and it lists every player', (await pa.locator('.photo-row').count()) === 6 && (await pa.getByText('사진 0/6 · 싸인 0/6').count()) === 1);

// photo: a wide picture becomes 4:5 and small
const wide = await png(1600, 900, '#c33');
await pa.getByLabel('김태완 사진 파일').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: wide });
await pa.getByRole('button', { name: '사진 삭제' }).waitFor();
const keys = Object.keys(db.storage);
const bigKey = keys.find(k => /^p7\/photo-[\w]+\.jpg$/.test(k)); const smallKey = keys.find(k => /^p7\/photo-[\w]+-s\.jpg$/.test(k));
ok('photo uploaded as a big and a small copy, both JPEG', !!bigKey && !!smallKey && db.storage[bigKey].type === 'multipart/form-data' || (db.storage[bigKey]?.size > 0));
const big = jpegSize(db.storage[bigKey].buf), small = jpegSize(db.storage[smallKey].buf);
ok('big copy is the 4:5 centre of a 16:9 picture (720x900), never upscaled', big && big.w === 720 && big.h === 900);
ok('small copy is 4:5 at 400 wide', small && small.w === 400 && small.h === 500);
ok('player_media points at the big copy', db.player_media.find(r => r.player_id === 'p7')?.photo_path === bigKey);
ok('the row shows a preview and the counter updates', (await pa.locator('.photo-row', { hasText: '김태완' }).locator('.photo-thumb img').count()) === 1 && (await pa.getByText('사진 1/6 · 싸인 0/6').count()) === 1);
await pa.screenshot({ path: `${out}/p1-admin-photos.png` });

// signature keeps its own shape, as PNG
const sign = await png(700, 240, '#123');
await pa.getByLabel('김태완 싸인 파일').setInputFiles({ name: 'sign.png', mimeType: 'image/png', buffer: sign });
await pa.getByRole('button', { name: '싸인 삭제' }).waitFor();
const signKey = Object.keys(db.storage).find(k => /^p7\/signature-[\w]+\.png$/.test(k));
ok('signature stored as a PNG next to the photo', !!signKey && db.player_media.find(r => r.player_id === 'p7').signature_path === signKey && db.player_media.find(r => r.player_id === 'p7').photo_path === bigKey);

// replacing the photo removes the old files
await pa.getByLabel('김태완 사진 파일').setInputFiles({ name: 'me2.png', mimeType: 'image/png', buffer: await png(800, 1200, '#36c') });
await pa.waitForFunction(() => true);
await pa.waitForTimeout(500);
const photoKeys = Object.keys(db.storage).filter(k => k.startsWith('p7/photo-'));
ok('replacing a photo keeps exactly one big and one small copy', photoKeys.length === 2 && !photoKeys.includes(bigKey));
const newBig = db.player_media.find(r => r.player_id === 'p7').photo_path;

// not a picture
await pa.getByLabel('박나로 사진 파일').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
await pa.getByText(/사진 파일\(JPG·PNG\)을 골라 주세요/).first().waitFor();
ok('a non-picture file is refused with a clear message and nothing is stored', !Object.keys(db.storage).some(k => k.startsWith('p14/')));

// visitors: squad card and player page show them
const V = await mk({ width: 390, height: 844 });
installFake(V.ctx, HOST, fake);
const pv = V.page;
await pv.goto(base + 'info/squad');
await pv.locator('.player-card').first().waitFor();
const card = pv.locator('.player-card', { hasText: '김태완' });
ok('squad card shows the small photo, others keep the number placeholder', (await card.locator('img').count()) === 1 && /-s\.jpg$/.test(await card.locator('img').getAttribute('src')) && (await pv.locator('.player-card .portrait:not(.has-photo)').count()) === 5);
await pv.waitForTimeout(400);
ok('the picture actually loads', await card.locator('img').evaluate(i => i.complete && i.naturalWidth > 0));
await card.click();
await pv.getByRole('heading', { name: '김태완' }).waitFor();
ok('player page uses the big photo and the signature', (await pv.locator('.portrait.large img').getAttribute('src')) === `${HOST}/storage/v1/object/public/player-media/${newBig}` && (await pv.locator('.signature img').getAttribute('src')).endsWith(signKey));
ok('no placeholder text left once both exist', (await pv.locator('.signature span').count()) === 0);
await pv.screenshot({ path: `${out}/p2-player.png`, fullPage: true });
ok('no horizontal scroll', !(await pv.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)));
const raw = await pv.evaluate(async host => (await (await fetch(`${host}/rest/v1/rpc/public_overview`, { method: 'POST', headers: { apikey: 'x', 'Content-Type': 'application/json' }, body: '{}' })).text()), HOST);
ok('overview carries only the file paths (no ids, no notes)', raw.includes('p7/photo-') && !/SECRET|"id"|updated_at/.test(raw));

// visitors cannot upload or delete
const up = await pv.evaluate(async host => (await fetch(`${host}/storage/v1/object/player-media/x.jpg`, { method: 'POST', headers: { apikey: 'x' }, body: 'x' })).status, HOST);
const del = await pv.evaluate(async host => (await fetch(`${host}/storage/v1/object/player-media`, { method: 'DELETE', headers: { apikey: 'x', 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: ['p7/signature'] }) })).status, HOST);
ok('anonymous upload and delete are refused', up === 403 && del === 403);

// deleting
await pa.getByRole('button', { name: '사진 삭제' }).click();
await pa.getByText('사진 0/6 · 싸인 1/6').waitFor();
ok('deleting a photo clears the path and both files', db.player_media.find(r => r.player_id === 'p7').photo_path === null && !Object.keys(db.storage).some(k => k.startsWith('p7/photo-')) && Object.keys(db.storage).some(k => k.startsWith('p7/signature-')));
await pv.goto(base + 'info/squad/7');
await pv.getByRole('heading', { name: '김태완' }).waitFor();
ok('player page falls back to the placeholder after deletion', (await pv.locator('.portrait.large:not(.has-photo)').count()) === 1);

await b.close();
if (errors.length) { console.log(errors); fails++; }
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
