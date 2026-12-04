// Records the short looping clips used on the website by driving the real dashboard in a browser.
// The manager and its stand-ins run in a throwaway container so no host paths or names show up on screen.
//   node scripts/capture-site.mjs <dir with corekeeper-manager, steamcmd, fakegame> <output dir>
import { chromium } from '../ui/node_modules/playwright-core/index.mjs';
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, writeFileSync, renameSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const [bin, out] = process.argv.slice(2);
if (!bin || !out) { console.error('usage: capture-site.mjs <bin dir> <out dir>'); process.exit(2); }
mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const W = { width: 960, height: 600 };

async function withApp(name, seedHome, fn) {
  const root = mkdtempSync(join(process.env.TMPDIR || tmpdir(), `cap-${name}-`));
  const app = join(root, 'app'); const home = join(root, 'home');
  cpSync(bin, app, { recursive: true }); mkdirSync(home, { recursive: true });
  if (seedHome) seedHome(home);
  const port = 18000 + Math.floor(Math.random() * 1000);
  const c = spawn('podman', ['run', '--rm', '--network', 'host', '--userns=keep-id', '--name', `cap-${name}`,
    '-v', `${app}:/app:Z`, '-v', `${home}:/home/you:Z`, '-w', '/app',
    '-e', 'HOME=/home/you', '-e', 'PATH=/app:/usr/bin:/bin', '-e', 'CK_NO_BROWSER=1', '-e', 'CK_NO_STEAMCMD_DOWNLOAD=1',
    '-e', 'FAKE_GAME_BIN=/app/fakegame', '-e', 'FAKE_STEAMCMD_DELAY_MS=900', '-e', 'DISPLAY=:0',
    'docker.io/library/alpine:3.20', '/app/corekeeper-manager', '--port', String(port)], { stdio: 'ignore' });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/healthz`)).ok) break; } catch { /* retry */ } await sleep(500); }
  const dir = join(root, 'video');
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium-browser', args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: W, locale: 'en-US', colorScheme: 'light', recordVideo: { dir, size: W }, bypassCSP: true });
  const page = await ctx.newPage();
  await page.goto(`http://127.0.0.1:${port}/ui/`);
  await page.waitForFunction(() => window.Alpine && window.Alpine.store('app').loaded);
  // a visible pointer, since recorded videos do not draw one
  await page.addStyleTag({ content: '#cur{position:fixed;z-index:99999;width:18px;height:18px;border-radius:50%;background:rgba(240,138,36,.85);box-shadow:0 0 0 4px rgba(240,138,36,.3);pointer-events:none;transition:transform .45s ease;left:0;top:0}' });
  await page.evaluate(() => { const d = document.createElement('div'); d.id = 'cur'; document.body.appendChild(d); });
  page.point = async (loc) => {
    const b = await loc.boundingBox();
    await page.evaluate(([x, y]) => { document.getElementById('cur').style.transform = `translate(${x}px,${y}px)`; }, [b.x + b.width / 2, b.y + b.height / 2]);
    await sleep(600);
  };
  page.tap = async (loc) => { await page.point(loc); await loc.click(); await sleep(500); };
  try { await fn(page, port); } finally {
    await sleep(1800);
    await ctx.close(); await browser.close();
    spawnSync('podman', ['stop', '-t', '1', `cap-${name}`]); c.kill();
  }
  const file = readdirSync(dir).find((f) => f.endsWith('.webm'));
  renameSync(join(dir, file), join(out, `${name}.raw.webm`));
}

await withApp('first-run', null, async (page) => {
  await sleep(1500);
  await page.tap(page.getByRole('button', { name: 'Download now' }));
  await page.getByText('The game server files are installed.').waitFor({ timeout: 60000 });
  await sleep(900);
  await page.tap(page.getByRole('button', { name: /Start a new world/ }));
  const name = page.locator('form:visible').getByLabel('World name');
  await page.point(name); await name.click(); await name.pressSequentially('Our first world', { delay: 70 }); await sleep(500);
  await page.tap(page.getByRole('button', { name: 'Start my world' }));
  await page.getByText('FakeGameID1234567').first().waitFor({ timeout: 30000 });
  await sleep(2200);
});

await withApp('find-saves', (home) => {
  const d = join(home, '.config', 'unity3d', 'Pugstorm', 'Core Keeper', 'Steam', '76561198000000002', 'worlds');
  mkdirSync(d, { recursive: true });
  writeFileSync(join(d, '1.world.gzip'), gzipSync(Buffer.from('a world ' + ' '.repeat(3000))));
}, async (page) => {
  await sleep(1200);
  await page.tap(page.getByRole('button', { name: /Continue an existing world/ }));
  await page.tap(page.getByRole('button', { name: 'Find my saves' }));
  await sleep(1500);
  await page.tap(page.locator('dialog[open]').getByRole('button', { name: 'Search', exact: true }).first());
  await page.locator('dialog[open] .finds li').first().waitFor({ timeout: 15000 });
  await sleep(1800);
  await page.tap(page.locator('dialog[open]').getByRole('button', { name: 'Use this world' }));
  await sleep(1200);
  await page.tap(page.getByRole('button', { name: 'Start my world' }));
  await page.getByText('FakeGameID1234567').first().waitFor({ timeout: 40000 });
  await sleep(2200);
});
console.log('recorded');
