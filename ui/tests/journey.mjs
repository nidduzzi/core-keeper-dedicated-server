// User-journey tests: the manager runs exactly as a user's copy would (a binary in its own folder, native
// defaults, no flags except the port), with a fake SteamCMD and a fake game server on PATH, and a browser
// walks through the screens a person would. Every step saves a screenshot.
//
//   MANAGER=/path/corekeeper-manager STUBS=/path/to/stubs CHROME=/usr/bin/chromium node tests/journey.mjs [J1|J2|J3|J4]
//
// STUBS holds steamcmd[.exe] and fakegame[.exe] (built from testtools/). ARTIFACTS is where screenshots go.
import { chromium } from 'playwright-core';
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync, readdirSync, createWriteStream } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, delimiter } from 'node:path';
import { gzipSync } from 'node:zlib';

const win = process.platform === 'win32';
const exe = (n) => (win ? n + '.exe' : n);
const MANAGER = process.env.MANAGER;
const STUBS = process.env.STUBS;
const ARTIFACTS = process.env.ARTIFACTS || join(process.cwd(), 'journey-artifacts');
if (!MANAGER || !STUBS) { console.error('set MANAGER and STUBS'); process.exit(2); }
const ONLY = process.argv[2];

let failures = 0;
const ok = (name, cond, extra = '') => { if (!cond) failures++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 60000, what = 'condition') {
  const end = Date.now() + ms;
  for (;;) {
    try { const v = await fn(); if (v) return v; } catch { /* retry */ }
    if (Date.now() > end) throw new Error('timed out waiting for ' + what);
    await sleep(300);
  }
}
const freePort = () => new Promise((res) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });

// One app folder per scenario: the manager binary alone in a fresh directory, like an unpacked download.
async function launch(name, { home = true, seed } = {}) {
  const root = mkdtempSync(join(tmpdir(), `ck-journey-${name}-`));
  const app = join(root, 'app');
  mkdirSync(app);
  const bin = join(app, exe('corekeeper-manager'));
  copyFileSync(MANAGER, bin);
  chmodSync(bin, 0o755);
  const homeDir = join(root, 'home');
  mkdirSync(homeDir);
  const pf = join(root, 'programfiles');
  mkdirSync(pf);
  if (seed) seed({ root, app, home: homeDir, pf });
  const port = await freePort();
  const env = {
    ...process.env,
    PATH: STUBS + delimiter + process.env.PATH,
    HOME: homeDir, USERPROFILE: homeDir, 'ProgramFiles(x86)': pf, ProgramFiles: pf,
    CK_NO_BROWSER: '1', DISPLAY: process.env.DISPLAY || ':0', CK_NO_STEAMCMD_DOWNLOAD: '1',
    FAKE_GAME_BIN: join(STUBS, exe('fakegame')), FAKE_STEAMCMD_DELAY_MS: '500',
  };
  delete env.GAME_PATH; delete env.DATA_PATH; delete env.UI_DIR;
  mkdirSync(join(ARTIFACTS, name), { recursive: true });
  const log = createWriteStream(join(ARTIFACTS, name, 'manager.log'));
  const child = spawn(bin, ['--port', String(port)], { cwd: app, env });
  child.stdout.pipe(log); child.stderr.pipe(log);
  const base = `http://127.0.0.1:${port}`;
  await until(async () => (await fetch(base + '/healthz')).ok, 20000, 'manager to listen');
  return {
    root, app, home: homeDir, base, port, child,
    async api(path, init) { const r = await fetch(base + path, init); return r.json(); },
    stop() {
      if (win) spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F']);
      else { child.kill('SIGTERM'); setTimeout(() => child.kill('SIGKILL'), 5000).unref(); }
    },
  };
}

async function withBrowser(fn) {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium-browser', headless: true, args: ['--no-sandbox'] });
  try { return await fn(browser); } finally { await browser.close(); }
}
async function openPage(browser, name, base) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  let n = 0;
  page.shot = async (step) => { n++; await page.screenshot({ path: join(ARTIFACTS, name, `${String(n).padStart(2, '0')}-${step}.png`), fullPage: true }); };
  await page.goto(base + '/ui/');
  await page.waitForFunction(() => window.Alpine && window.Alpine.store('app').loaded);
  page.errors = errors;
  return page;
}
const instanceDir = (app) => { const d = join(app, 'data', 'instances'); return join(d, readdirSync(d).find((x) => x.startsWith('inst_'))); };
const savedArgs = (app) => JSON.parse(readFileSync(join(instanceDir(app), 'fakegame-args.json'), 'utf8'));
const goodWorld = (text) => gzipSync(Buffer.from(text + ' '.repeat(2000)));

async function runningWithGameId(s) {
  return until(async () => { const st = await s.api('/api/status'); return st.status === 'running' && st.gameId ? st : null; }, 90000, 'the server to run with a Game ID');
}

// ---------------------------------------------------------------- J1: fresh install -> new world
async function J1() {
  const s = await launch('J1-new-world');
  try {
    await withBrowser(async (browser) => {
      const page = await openPage(browser, 'J1-new-world', s.base);
      await page.getByText('Get your server running').waitFor({ timeout: 15000 });
      ok('J1 first-run guide is the first thing seen', await page.getByText('Get your server running').isVisible());
      await page.getByText('(about 0.5 GB)').waitFor({ timeout: 15000 });
      ok('J1 game files are reported missing', true);
      await page.shot('first-run');
      await page.getByRole('button', { name: 'Download now' }).click();
      await page.getByText(/Downloading game files: \d+%/).first().waitFor({ timeout: 20000 });
      ok('J1 download progress is shown', true);
      await page.shot('downloading');
      await page.getByText('The game server files are installed.').waitFor({ timeout: 60000 });
      ok('J1 game files become ready', existsSync(join(s.app, 'game', exe('CoreKeeperServer'))));
      await page.shot('files-ready');

      await page.getByRole('button', { name: /Start a new world/ }).click();
      await page.locator('form:visible').getByLabel('World name').fill('Journey World');
      await page.locator('form:visible select').selectOption({ label: 'Hard / Expert Mode' });
      await page.shot('new-world-form');
      await page.getByRole('button', { name: 'Start my world' }).click();
      const st = await runningWithGameId(s);
      ok('J1 server runs and a Game ID is available', st.gameId === 'FakeGameID1234567', st.gameId);
      await page.getByText('FakeGameID1234567').first().waitFor({ timeout: 10000 });
      ok('J1 the Game ID is shown on the page', true);
      await page.shot('running');
      const rec = savedArgs(s.app);
      ok('J1 game got slot 0, the world name and Steam relay mode', rec.slot === 0 && rec.name === 'Journey World' && !rec.direct, JSON.stringify(rec.args));
      ok('J1 no browser errors', page.errors.length === 0, page.errors.join(' | '));
    });
  } finally { s.stop(); }
}

// ---------------------------------------------------------------- J2: fresh install -> find my saves -> import
async function J2() {
  const account = '76561198000000002';
  const save = goodWorld('my real world');
  const seed = ({ home, pf }) => {
    const base = win ? join(home, 'AppData', 'LocalLow', 'Pugstorm', 'Core Keeper', 'Steam', account, 'worlds')
      : join(home, '.config', 'unity3d', 'Pugstorm', 'Core Keeper', 'Steam', account, 'worlds');
    mkdirSync(base, { recursive: true });
    writeFileSync(join(base, '2.world.gzip'), save);
    writeFileSync(join(base, '2.world.gzip.pugbackup'), save);
    const cfg = win ? join(pf, 'Steam', 'config') : join(home, '.local', 'share', 'Steam', 'config');
    mkdirSync(cfg, { recursive: true });
    writeFileSync(join(cfg, 'loginusers.vdf'), `"users"\n{\n\t"${account}"\n\t{\n\t\t"AccountName"\t\t"tester"\n\t\t"MostRecent"\t\t"1"\n\t}\n}\n`);
    seed.src = join(base, '2.world.gzip');
  };
  const s = await launch('J2-existing-world', { seed });
  try {
    await withBrowser(async (browser) => {
      const page = await openPage(browser, 'J2-existing-world', s.base);
      await page.getByRole('button', { name: /Continue an existing world/ }).click();
      await page.shot('choose-existing');
      await page.getByRole('button', { name: 'Find my saves' }).click();
      await page.getByText(/It only reads/).waitFor();
      ok('J2 the dialog says what the search does and does not do', true);
      await page.shot('find-dialog');
      await page.locator('dialog[open]').getByRole('button', { name: 'Search', exact: true }).first().click();
      await page.locator('dialog[open] .finds li').first().waitFor({ timeout: 15000 });
      const rows = await page.locator('dialog[open] .finds li').count();
      ok('J2 exactly one world found (the backup is not offered)', rows === 1, String(rows));
      const text = await page.locator('dialog[open] .finds li').first().innerText();
      ok('J2 the result shows its slot and its path', text.includes('slot 2') && text.includes('2.world.gzip'), text.replace(/\n/g, ' '));
      await page.locator('dialog[open] summary').click();
      ok('J2 the list of searched places is available', (await page.locator('dialog[open] details li').count()) > 0);
      await page.shot('found');
      await page.locator('dialog[open] input[type=text], dialog[open] label:has-text("Name for this world") input').first().fill('Imported Home');
      await page.locator('dialog[open]').getByRole('button', { name: 'Use this world' }).click();
      await page.getByText('Chosen: Imported Home').waitFor();
      await page.shot('chosen');
      await page.getByRole('button', { name: 'Start my world' }).click();
      const st = await runningWithGameId(s);
      ok('J2 server runs with the imported world', st.worldName === 'Imported Home', JSON.stringify({ w: st.worldName, slot: st.activeWorld }));
      const rec = savedArgs(s.app);
      ok('J2 the game found an existing world in the same slot', rec.existed === true && rec.slot === 2, JSON.stringify(rec));
      const copied = readFileSync(join(instanceDir(s.app), 'worlds', '2.world.gzip'));
      ok('J2 the world was copied byte for byte', Buffer.compare(copied, save) === 0);
      ok('J2 the original was left untouched', Buffer.compare(readFileSync(seed.src), save) === 0);
      await page.shot('running');
      ok('J2 no browser errors', page.errors.length === 0, page.errors.join(' | '));
    });
  } finally { s.stop(); }
}

// ---------------------------------------------------------------- J3: first start with an old dedicated-server folder
async function J3() {
  const save = goodWorld('old server world');
  const seed = ({ app }) => {
    mkdirSync(join(app, 'data', 'worlds'), { recursive: true });
    writeFileSync(join(app, 'data', 'worlds', '0.world.gzip'), save);
    writeFileSync(join(app, 'data', 'ServerConfig.json'), JSON.stringify({ world: 0, worldName: 'Old Home', password: 'pw', maxNumberPlayers: 4, worldMode: 0, worldSeed: '' }));
  };
  const s = await launch('J3-old-server-data', { seed });
  try {
    await withBrowser(async (browser) => {
      const page = await openPage(browser, 'J3-old-server-data', s.base);
      ok('J3 the guide is not shown: the old world was imported', !(await page.getByText('Get your server running').isVisible()));
      await page.getByRole('button', { name: 'Start Server' }).first().waitFor({ timeout: 10000 });
      await page.shot('imported-automatically');
      await page.getByRole('button', { name: 'Start Server' }).first().click();
      const st = await runningWithGameId(s);
      ok('J3 the old world runs', st.worldName === 'Old Home' && st.maxPlayers === 4, JSON.stringify({ w: st.worldName, m: st.maxPlayers }));
      const rec = savedArgs(s.app);
      ok('J3 the game loaded the existing world', rec.existed === true, JSON.stringify(rec));
      await page.shot('running');
      ok('J3 no browser errors', page.errors.length === 0, page.errors.join(' | '));
    });
  } finally { s.stop(); }
}

// ---------------------------------------------------------------- J4: several instances, ports chosen automatically
async function J4() {
  const s = await launch('J4-ports');
  try {
    await withBrowser(async (browser) => {
      const page = await openPage(browser, 'J4-ports', s.base);
      await page.goto(s.base + '/ui/#/instances');
      await page.waitForSelector('form.card');
      const make = async (name, mode) => {
        const form = page.locator('form.card').first();
        await form.locator('input[maxlength="40"]').first().fill(name);
        await form.locator('select').selectOption(mode);
        await form.getByRole('button', { name: 'Create' }).click();
        await page.locator('tbody tr', { hasText: name }).first().waitFor({ timeout: 15000 });
      };
      await make('relay one', 'sdr');
      await make('direct one', 'direct');
      await make('direct two', 'direct');
      await make('relay two', 'sdr');
      const list = await s.api('/api/instances');
      const ports = list.map((i) => i.port);
      ok('J4 four instances created without a port conflict', list.length === 4, JSON.stringify(ports));
      ok('J4 ports are all different', new Set(ports).size === ports.length, JSON.stringify(ports));
      await page.shot('four-instances');
      ok('J4 no browser errors', page.errors.length === 0, page.errors.join(' | '));
    });
  } finally { s.stop(); }
}

// ---------------------------------------------------------------- J5: fresh install -> upload a world file instead
async function J5() {
  const save = goodWorld('uploaded world');
  const s = await launch('J5-upload-world');
  try {
    await withBrowser(async (browser) => {
      const page = await openPage(browser, 'J5-upload-world', s.base);
      await page.getByRole('button', { name: /Continue an existing world/ }).click();
      await page.locator('summary', { hasText: 'Upload a world file instead' }).click();
      const file = join(s.root, '3.world.gzip');
      writeFileSync(file, save);
      await page.locator('input[type=file]:visible').setInputFiles(file);
      await page.getByText(/3\.world\.gzip \(/).waitFor();
      ok('J5 the chosen file is shown before anything is imported', true);
      await page.shot('file-chosen');
      await page.getByRole('button', { name: 'Start my world' }).click();
      const st = await runningWithGameId(s);
      ok('J5 server runs', st.status === 'running');
      const rec = savedArgs(s.app);
      ok('J5 the game found the uploaded world in the slot it was started with', rec.existed === true, JSON.stringify(rec));
      const copied = readFileSync(join(instanceDir(s.app), 'worlds', `${rec.slot}.world.gzip`));
      ok('J5 the uploaded bytes are what the game loaded', Buffer.compare(copied, save) === 0);
      await page.shot('running');
      ok('J5 no browser errors', page.errors.length === 0, page.errors.join(' | '));
    });
  } finally { s.stop(); }
}

const all = { J1, J2, J3, J4, J5 };
for (const [k, fn] of Object.entries(all)) {
  if (ONLY && ONLY !== k) continue;
  console.log(`--- ${k}`);
  try { await fn(); } catch (e) { failures++; console.log('FAIL ' + k + ' crashed: ' + (e.stack || e)); }
}
process.exit(failures ? 1 : 0);
