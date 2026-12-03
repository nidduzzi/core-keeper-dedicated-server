import { chromium } from 'playwright-core';
// Shell test: lazy views, instance picker, toasts, confirm + restart dialogs, theme.
// Usage: BASE=http://127.0.0.1:18090/ui/ PASS=testpw node tests/shell.mjs   (manager with a fresh data dir)
const base = process.env.BASE || 'http://127.0.0.1:18090/ui/';
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium-browser', headless: true, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ locale: 'en-US', httpCredentials: { username: 'admin', password: process.env.PASS || 'testpw' }, viewport: { width: 1100, height: 760 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
let failed = 0;
const ok = (name, cond, extra = '') => { if (!cond) failed++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };
const api = new URL('../api/', base).href;
for (const name of ['One', 'Two']) {
  const r = await page.request.post(api + 'instances', { data: { name, worldName: name, networkMode: 'sdr', worldIndex: name === 'One' ? 0 : 1, maxPlayers: 10, port: name === 'One' ? 27015 : 27025 }, headers: { Origin: new URL(base).origin } });
  await new Promise((r) => setTimeout(r, 1100)); // instance ids are per-second timestamps
  if (!r.ok()) console.log('seed ' + name + ': HTTP ' + r.status() + ' ' + (await r.text()));
}

await page.goto(base);
await page.waitForFunction(() => window.Alpine && window.Alpine.store('app').loaded && window.Alpine.store('i18n').ready);
ok('sidebar generated from routes', (await page.locator('.sidebar a').count()) === 9);
ok('console view not fetched before it is visited', (await page.locator('.console').count()) === 0);
await page.goto(base + '#/console');
await page.waitForSelector('.console');
ok('console view lazy-loaded and live', await page.locator('.console').isVisible());
ok('console heading translated', (await page.locator('#h-con').innerText()) === 'Live Logs');

// instance picker
await page.goto(base + '#/dashboard');
await page.waitForSelector('.topbar select');
const names = await page.locator('.topbar select option').allInnerTexts();
ok('picker lists instances', names.includes('One') && names.includes('Two'), names.join(','));
await page.selectOption('.topbar select', { label: 'Two' });
const switched = await page.waitForFunction(() => document.querySelector('.card-head h2')?.textContent === 'Two', null, { timeout: 8000 }).then(() => true, () => false);
ok('picker switches the current instance', switched);

// toasts
await page.evaluate(() => window.Alpine.store('ui').ok('<b>saved</b>'));
const toast = page.locator('.toast').first();
await toast.waitFor();
ok('toast shown as text, not HTML', (await toast.innerText()).includes('<b>saved</b>') && (await toast.locator('b').count()) === 0);
await toast.locator('.x').click();
ok('toast dismissable', (await page.locator('.toast').count()) === 0);

// confirm dialog
const p1 = page.evaluate(() => window.Alpine.store('ui').confirm({ title: 'Delete?', message: 'Really', confirmText: 'Delete', danger: true }));
await page.waitForSelector('dialog[open] #cd-title');
ok('confirm dialog is a modal with the given title', (await page.locator('#cd-title').innerText()) === 'Delete?');
ok('danger style applied', (await page.locator('dialog[open] .btn-danger').count()) === 1);
await page.locator('dialog[open] .btn-danger').click();
ok('confirm resolves true', (await p1) === true);
const p2 = page.evaluate(() => window.Alpine.store('ui').confirm({ title: 'Again?' }));
await page.waitForSelector('dialog[open] #cd-title');
await page.keyboard.press('Escape');
ok('Esc resolves false and closes', (await p2) === false && (await page.locator('dialog[open]').count()) === 0);

// restart prompt
await page.evaluate(() => window.Alpine.store('ui').askRestart());
await page.waitForSelector('dialog[open] #rd-title');
ok('restart prompt shows', (await page.locator('#rd-title').innerText()) === 'Configuration Updated');
await page.getByRole('button', { name: 'Restart Later' }).click();
ok('restart later closes', (await page.locator('dialog[open]').count()) === 0);

// theme
const theme = () => page.evaluate(() => document.documentElement.dataset.theme || 'system');
ok('theme starts as system', (await theme()) === 'system');
await page.locator('.theme-btn').click();
ok('theme -> light', (await theme()) === 'light');
await page.locator('.theme-btn').click();
ok('theme -> dark', (await theme()) === 'dark' && (await page.evaluate(() => getComputedStyle(document.body).backgroundColor)) === 'rgb(16, 18, 22)');
ok('theme stored as ck_theme_mode', (await page.evaluate(() => localStorage.getItem('ck_theme_mode'))) === 'dark');
await page.reload();
await page.waitForFunction(() => window.Alpine && window.Alpine.store('i18n').ready);
ok('theme persists across reload', (await theme()) === 'dark');

await page.setViewportSize({ width: 390, height: 800 });
ok('no horizontal scroll at 390px', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));

console.log(errors.length ? 'browser console errors/warnings:\n' + errors.join('\n') : 'browser console errors/warnings: none');
await browser.close();
process.exit(failed || errors.length ? 1 : 0);
