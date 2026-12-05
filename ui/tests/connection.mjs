import { chromium } from 'playwright-core';
// Connection card for a Direct instance: addresses, copy buttons, message for a friend, remembered address, test.
// Usage: BASE=http://127.0.0.1:18090/ui/ PASS=testpw node tests/connection.mjs   (manager with a fresh data dir)
const base = process.env.BASE || 'http://127.0.0.1:18090/ui/';
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium-browser', headless: true, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ locale: 'en-US', httpCredentials: { username: 'admin', password: process.env.PASS || 'testpw' }, viewport: { width: 1100, height: 900 } });
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(base).origin });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
let failed = 0;
const ok = (name, cond, extra = '') => { if (!cond) failed++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };
const api = new URL('../api/', base).href;
const origin = { Origin: new URL(base).origin };
const r = await page.request.post(api + 'instances', { data: { name: 'Lan', worldName: 'Lan World', networkMode: 'direct', worldIndex: 0, maxPlayers: 4, port: 27015, password: 'secret1' }, headers: origin });
ok('direct instance created', r.ok(), String(r.status()));

await page.goto(base);
await page.waitForFunction(() => window.Alpine && window.Alpine.store('app').loaded && window.Alpine.store('i18n').ready);
const card = page.locator('[x-data="connection"]');
await card.waitFor();
await page.waitForFunction(() => document.querySelector('[x-data="connection"] dl.conn'));
ok('port is shown', (await card.locator('dl.conn').innerText()).includes('27015'));
ok('password is hidden by default', !(await card.locator('dl.conn').innerText()).includes('secret1'));
await card.getByRole('button', { name: 'Show' }).click();
ok('password shows after Show', (await card.locator('dl.conn').innerText()).includes('secret1'));
await card.getByRole('button', { name: 'Hide' }).click();
ok('password hides again', !(await card.locator('dl.conn').innerText()).includes('secret1'));

// set an address by hand, it is offered, chosen and remembered
await card.locator('summary').click();
await card.locator('details input').fill('192.168.77.7');
await card.getByRole('button', { name: 'Use', exact: true }).click();
await page.waitForFunction(() => [...document.querySelectorAll('[x-data="connection"] select option')].some((o) => o.value === '192.168.77.7'));
ok('typed address is offered and chosen', (await card.locator('select').inputValue()) === '192.168.77.7');
await page.reload();
await page.waitForFunction(() => document.querySelector('[x-data="connection"] select'));
await page.waitForFunction(() => document.querySelector('[x-data="connection"] select').value === '192.168.77.7');
ok('choice survives a reload', true);

await card.getByRole('button', { name: 'Copy message for a friend' }).click();
const clip = await page.evaluate(() => navigator.clipboard.readText());
ok('message for a friend has address, port and password', clip.includes('192.168.77.7') && clip.includes('27015') && clip.includes('secret1'), JSON.stringify(clip));

// the test works from this computer; nothing answers on that port, which must be reported calmly
await card.getByRole('button', { name: 'Test', exact: true }).click();
await card.locator('.banner:visible').waitFor({ timeout: 15000 });
ok('test reports a result', (await card.locator('.banner:visible').innerText()).length > 10, await card.locator('.banner:visible').innerText());

// the test refuses public addresses
const pub = await page.request.post(api + 'connection/test', { data: { host: '8.8.8.8' }, headers: origin });
ok('test refuses a public address', pub.status() === 400, String(pub.status()));
const bad = await page.request.post(api + 'connection', { data: { host: 'x;rm -rf' }, headers: origin });
ok('invalid address is rejected', bad.status() === 400, String(bad.status()));

await card.locator('summary').click();
await card.getByRole('button', { name: 'Forget' }).click();
await page.waitForFunction(() => document.querySelector('[x-data="connection"] select').value !== '192.168.77.7');
ok('forgetting the address returns to the detected one', true);
ok('no browser errors', errors.length === 0, errors.join(' | '));
await browser.close();
process.exit(failed ? 1 : 0);
