// Headless checks for the Twisters tab and the improvement notes.
// Run from the repo root:  node tests/twisters.headless.js [screenshot-folder]
// Needs Playwright with Chromium. A fake microphone records; the family database is mocked, never touched.
// Set SUPABASE_UMD to a copy of supabase-js's dist/umd/supabase.js to check sign-in and sharing as well.
const http = require('http');
const fs = require('fs');
const path = require('path');
let chromium;
try { ({ chromium } = require('playwright')); } catch (_) { ({ chromium } = require(path.join(require('child_process').execSync('npm root -g').toString().trim(), 'playwright'))); }

const ROOT = path.resolve(__dirname, '..');
const OUT = process.argv[2] ? path.resolve(process.argv[2]) : null;
const UMD = process.env.SUPABASE_UMD;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const serve = () => new Promise((r) => {
  const srv = http.createServer((req, res) => {
    const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  srv.listen(0, () => r(srv));
});

let failures = 0;
const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); if (!ok) failures++; };

// A pretend Family project: sign-in, the notes table and the recordings folder.
function mockDatabase() {
  const db = { notes: [], files: new Map(), tick: 0 };
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  db.route = async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    const method = req.method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (p === '/auth/v1/token') return json(route, { access_token: 'test', refresh_token: 'test', expires_in: 3600, token_type: 'bearer', user: { id: 'u1', email: 'test@example.com' } });
    if (p === '/rest/v1/gen_notes') {
      if (method === 'POST') { db.notes.push(...[].concat(req.postDataJSON())); return json(route, [], 201); }
      if (method === 'PATCH') { const id = url.searchParams.get('identifier').slice(3); db.notes.filter((n) => n.identifier === id).forEach((n) => Object.assign(n, req.postDataJSON())); return json(route, []); }
      return json(route, db.notes);
    }
    if (p.startsWith('/storage/v1/object/list/')) return json(route, [...db.files].map(([name, f]) => ({ id: name, name, updated_at: f.at })));
    if (p.startsWith('/storage/v1/object/speech-therapy/twisters/')) {
      const name = p.split('/').pop();
      if (method === 'GET') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'audio/webm', body: db.files.get(name).body });
      db.files.set(name, { at: `2026-01-01T00:00:${String(++db.tick).padStart(2, '0')}Z`, body: req.postDataBuffer() });
      return json(route, { Key: name });
    }
    return json(route, []);
  };
  return db;
}

(async () => {
  const srv = await serve();
  const url = `http://localhost:${srv.address().port}/index.html#twisters`;
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const db = mockDatabase();
  const errors = [];
  async function device(viewport) {
    const ctx = await browser.newContext({ viewport, permissions: ['microphone'] });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await ctx.route(/cdn\.jsdelivr\.net/, (r) => {
      if (!UMD) return r.abort();
      const file = r.request().url().endsWith('supabase.min.js') ? UMD : path.join(path.dirname(UMD), r.request().url().split('/').pop());
      r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(file) });
    });
    await ctx.route(/supabase\.co/, db.route);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) errors.push(m.text()); });
    await page.goto(url);
    await page.waitForSelector('.tw-item');
    return page;
  }
  const count = (page, sel) => page.$$eval(sel, (a) => a.length);
  const text = (page, sel) => page.$eval(sel, (e) => e.textContent);
  const shot = async (page, name) => { if (OUT) { fs.mkdirSync(OUT, { recursive: true }); await page.screenshot({ path: path.join(OUT, name + '.png') }); } };
  const noSideScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

  const page = await device({ width: 820, height: 1180 });
  check(await count(page, '.tw-item') >= 10, `${await count(page, '.tw-item')} English items`);
  await shot(page, 'ipad_list_en');
  await page.click('[data-tw="lang"][data-v="zh"]');
  check(await count(page, '.tw-item') >= 10, `${await count(page, '.tw-item')} Mandarin items`);
  await page.click('[data-tw="open"][data-v="zh-four-ten"]');
  check(await count(page, '.zc.s') === 10 && await count(page, '.zc.sh') === 16, 'Four and ten marks 10 s and 16 sh characters');
  check(await noSideScroll(page), 'no sideways scroll on iPad');
  await shot(page, 'ipad_four_ten');
  await page.click('[data-tw="back"]');
  await page.click('[data-tw="lang"][data-v="en"]');
  await page.click('[data-tw="open"][data-v="en-shells"]');
  check(await page.$eval('[data-tw="listen"]', (b) => b.disabled), 'Listen is off until a family voice is recorded');

  // record one line, then listen and copy
  await page.click('[data-tw="mode"][data-v="record"]');
  await page.click('[data-tw="rec"][data-v="0"]');
  await page.waitForTimeout(1200);
  check((await text(page, '.tw-line')).includes('Stop'), 'recording shows a Stop button');
  await page.click('[data-tw="rec"][data-v="0"]');
  await page.waitForSelector('[data-tw="listen"][data-v="0"]:not([disabled])');
  check((await text(page, '.tw-line')).includes('saved on this device'), 'recording is saved on the device');
  await page.click('[data-tw="mode"][data-v="listen"]');
  await page.click('[data-tw="listen"][data-v="0"]');
  await page.waitForTimeout(200);
  check(await count(page, '.tw-line.now') === 1, 'the line being played is lit');
  await page.waitForTimeout(2000);
  await page.click('[data-tw="slow"][data-v="0"]');
  await page.click('[data-tw="turn"][data-v="0"]');
  await page.waitForTimeout(900);
  await page.click('[data-tw="turn"][data-v="0"]');
  await page.waitForSelector('[data-tw="both"]');
  await page.click('[data-tw="both"]');
  check(true, 'my turn, then hear us both');
  await shot(page, 'ipad_listen');
  await page.click('[data-tw="all"]');

  await page.reload();
  await page.waitForSelector('.tw-item');
  await page.waitForTimeout(400);
  check((await text(page, '[data-v="en-shells"]')).includes('1/4'), 'recording is still there after reload');

  // notes: signed out, they stay on the device
  await page.click('[data-tw="open"][data-v="en-shells"]');
  await page.click('#gear');
  check((await text(page, '#n-card')).includes('She sells seashells'), 'a note knows which item is on screen');
  await page.fill('#n-box', 'Make line 2 bigger');
  await page.click('#n-save');
  check((await text(page, '#n-list')).includes('Make line 2 bigger') && (await text(page, '#n-status')).includes('On this device only'), 'signed out: note saved on the device and says so');
  await page.reload();
  await page.waitForSelector('.tw-item');
  await page.click('#gear');
  check((await text(page, '#n-list')).includes('Make line 2 bigger'), 'note is still there after reload');
  await shot(page, 'ipad_notes');

  if (UMD) {
    await page.fill('#s-email', 'test@example.com');
    await page.fill('#s-pass', 'x');
    await page.click('#s-in');
    await page.waitForTimeout(2500);
    check(db.notes.length === 1 && db.notes[0].project === 'Speech Therapy' && db.notes[0].status === 'open', 'signing in sends the waiting note to gen_notes as open');
    check(db.files.has('en-shells-1'), 'signing in shares the recording');
    await page.click('#n-list [data-to="done"]');
    await page.waitForTimeout(800);
    check(db.notes[0].status === 'done', 'Mark done updates the family list');
    check((await text(page, '#n-list')).includes('No open notes'), 'a done note leaves the Open list');
    await page.selectOption('#n-filter', 'all');
    check((await text(page, '#n-list')).includes('Reopen'), 'All shows it, with Reopen');

    const second = await device({ width: 390, height: 844 });
    await second.click('#gear');
    await second.fill('#s-email', 'test@example.com');
    await second.fill('#s-pass', 'x');
    await second.click('#s-in');
    await second.waitForTimeout(2500);
    await second.click('#close-drawer');
    check((await text(second, '[data-v="en-shells"]')).includes('1/4'), 'a second device receives the family recording');
    check(await noSideScroll(second), 'no sideways scroll on a phone');
    await shot(second, 'phone_list');
    await second.click('[data-tw="open"][data-v="en-seaside"]');
    check(await noSideScroll(second), 'no sideways scroll in a poem on a phone');
    await shot(second, 'phone_poem');
  } else console.log('SKIP  sign-in and sharing (set SUPABASE_UMD)');

  const wide = await device({ width: 1366, height: 800 });
  check(await noSideScroll(wide), 'no sideways scroll on a laptop');
  for (const t of ['survey', 'videos', 'diagrams', 'words']) {
    await wide.click(`.tab[data-tab="${t}"]`);
    await wide.waitForTimeout(300);
    check((await text(wide, '#screen')).length > 40, `${t} tab still draws`);
  }
  await wide.click('[data-deck="send"]');
  check(await count(wide, '.wchip') === 17, 'S at the end deck has 17 words');

  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await browser.close();
  srv.close();
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
