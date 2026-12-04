import { chromium } from 'playwright-core';
// Browser smoke test for the Alpine UI. Usage:
//   npm i playwright-core && BASE=http://127.0.0.1:8080/ui/ PASS=secret CHROME=/usr/bin/chromium node ui/tests/smoke.mjs
// Run it against a manager with NO instances yet (it creates one named 'alpha').
const base = process.env.BASE || 'http://127.0.0.1:18090/ui/';
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium-browser', headless: true, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ httpCredentials: { username: 'admin', password: process.env.PASS || 'testpw' }, viewport: { width: 1100, height: 760 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
const ok = (name, cond, extra = '') => console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));

await page.goto(base);
await page.waitForSelector('.sidebar a');
ok('title', (await page.title()) === 'Core Keeper Manager');
ok('nav highlights dashboard', (await page.locator('.sidebar a.active').innerText()) === 'Overview');
await page.waitForFunction(() => window.Alpine && window.Alpine.store('app').loaded);
ok('first-run guide shown', await page.locator('text=Get your server running').isVisible());

// create an instance through the form
await page.click('a[href="#/instances"]');
await page.waitForSelector('h1#h-inst', { state: 'visible' });
ok('route -> instances', true);
await page.waitForFunction(() => document.querySelector('.sidebar a.active')?.textContent === 'Instances');
ok('nav follows route', true);
const portField = page.locator('form.card').first().locator('label:has(input[min="1024"])');
ok('direct-only fields hidden', !(await portField.isVisible()));
await page.selectOption('form.card >> nth=0 >> select', 'direct');
await portField.waitFor({ state: 'visible', timeout: 3000 }).catch(() => {});
ok('direct-only fields shown', await portField.isVisible());
await page.locator('form.card input[maxlength="40"]').first().fill('alpha');
await page.click('form.card >> nth=0 >> button.btn-primary');
await page.waitForSelector('tbody tr');
ok('instance row appears', (await page.locator('tbody tr td').first().innerText()) === 'alpha');
ok('status badge', (await page.locator('tbody .badge').first().innerText()) === 'Stopped');
ok('row marked current', await page.locator('tr.row-current').count() === 1);
ok('select button disabled for current', await page.locator('tbody .btn-small >> nth=0').isDisabled());

// dashboard reflects it
await page.click('a[href="#/dashboard"]');
await page.waitForSelector('.card-head h2');
ok('dashboard shows instance', (await page.locator('.card-head h2').innerText()) === 'alpha');
ok('start enabled, stop disabled', !(await page.locator('button:text-is("Start Server")').first().isDisabled()) && await page.locator('button:text-is("Stop Server")').first().isDisabled());

// console: websocket + start (fails: no game files here, but the manager logs it)
await page.click('a[href="#/console"]');
await page.waitForSelector('.console-section .badge-running', { timeout: 8000 }).catch(() => {});
ok('console live badge', (await page.locator('.console-section .badge').innerText()) === 'Live');
await page.click('a[href="#/dashboard"]');
await page.click('button:text-is("Start Server")');
await page.click('a[href="#/console"]');
await page.waitForFunction(() => document.querySelectorAll('.console > div').length > 0, null, { timeout: 8000 }).catch(() => {});
const lines = await page.locator('.console > div').count();
ok('console received log lines', lines > 0, `(${lines} lines)`);
if (lines) console.log('  first line: ' + (await page.locator('.console > div').first().innerText()).slice(0, 110));
await page.screenshot({ path: 'console.png' });
await page.click('a[href="#/dashboard"]'); await page.waitForTimeout(500);
await page.screenshot({ path: 'dashboard.png' });

// XSS check: a log line with HTML must be rendered as text
await page.evaluate(() => { document.querySelector('[x-data="consoleView"]'); });
await page.click('a[href="#/console"]');
await page.evaluate(() => { const el = document.querySelector('.console-section'); const d = window.Alpine.$data(el); d.enqueue('<img src=x onerror="window.__xss=1"> test'); });
await page.waitForTimeout(300);
ok('log HTML is not executed', !(await page.evaluate(() => window.__xss)));

// log filter + line counter
await page.fill('.log-search', 'Manager');
ok('log filter keeps matching lines', (await page.locator('.console > div:not([hidden])').count()) > 0);
await page.fill('.log-search', 'zzz-no-such-line');
ok('log filter hides the rest', (await page.locator('.console > div:not([hidden])').count()) === 0);
await page.fill('.log-search', '');
ok('clearing the filter restores lines', (await page.locator('.console > div:not([hidden])').count()) > 0);
ok('line counter shown', /\d+ lines/.test(await page.locator('.console-section .small').innerText()));

// mobile layout
await page.setViewportSize({ width: 390, height: 780 });
await page.click('a[href="#/dashboard"]'); await page.waitForTimeout(300);
const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
ok('no horizontal page scroll at 390px', !overflow);
await page.screenshot({ path: 'mobile.png' });

console.log('\nbrowser console errors/warnings: ' + (errors.length ? '\n  ' + errors.join('\n  ') : 'none'));
await browser.close();
