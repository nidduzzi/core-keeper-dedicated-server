import { chromium } from 'playwright-core';
// Dashboard extras + About. Usage: BASE=... PASS=... node tests/dashboard.mjs   (fresh data dir)
const base = process.env.BASE || 'http://127.0.0.1:18090/ui/';
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium-browser', headless: true, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ locale: 'en-US', permissions: ['clipboard-read', 'clipboard-write'], httpCredentials: { username: 'admin', password: process.env.PASS || 'testpw' }, viewport: { width: 1200, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !/status of 40\d/.test(m.text())) errors.push(m.type() + ': ' + m.text()); });
let failed = 0;
const ok = (name, cond, extra = '') => { if (!cond) failed++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };
const api = new URL('../api/', base).href;
const hdr = { Origin: new URL(base).origin };
await page.request.post(api + 'instances', { data: { name: 'Alpha', worldName: 'Home', port: 27015 }, headers: hdr });
await page.request.post(api + 'instances', { data: { name: 'Direct', worldName: 'D', port: 27025, networkMode: 'direct' }, headers: hdr });

await page.goto(base);
await page.waitForFunction(() => window.Alpine?.store('app').loaded && window.Alpine.store('i18n').ready);
const dash = page.locator('section[aria-labelledby="h-dash"]');
await page.selectOption('.topbar select', { label: 'Alpha' });
await dash.getByText('Steam SDR Game ID').waitFor();
ok('offline Game ID notice', (await dash.innerText()).includes('Server is offline'));
ok('copy disabled without a Game ID', await dash.getByRole('button', { name: 'Copy Game ID' }).isDisabled());
ok('update enabled while stopped', await dash.getByRole('button', { name: 'SteamCMD Update Server' }).isEnabled());
ok('refresh and logs link present', (await dash.getByRole('link', { name: 'View Live Logs' }).getAttribute('href')) === '#/console');

// confirm before update; cancel does nothing
await dash.getByRole('button', { name: 'SteamCMD Update Server' }).click();
await page.waitForSelector('dialog[open] #cd-title');
ok('update asks first', (await page.locator('#cd-title').innerText()) === 'Update Server Files?');
await page.locator('dialog[open]').getByRole('button', { name: 'Cancel', exact: true }).click();
ok('cancel leaves the server alone', (await (await page.request.get(api + 'status?instance=' + (await (await page.request.get(api + 'instances')).json())[0].id)).json()).status === 'stopped');

// direct-mode instance shows connection info instead of a Game ID
await page.selectOption('.topbar select', { label: 'Direct' });
await dash.getByText('Direct Connect Mode').waitFor();
await dash.locator('dl.conn').waitFor();
ok('direct mode shows the port', (await dash.locator('dl.conn').innerText()).includes('27025'));

// language: dashboard texts follow
await page.selectOption('.lang select', 'es');
await page.waitForFunction(() => document.documentElement.lang === 'es');
ok('dashboard re-renders in Spanish', !(await dash.innerText()).includes('Direct Connect Mode'));
await page.selectOption('.lang select', 'en');

// about
await page.goto(base + '#/about');
const about = page.locator('section[aria-labelledby="h-about"]');
await about.locator('h2').first().waitFor();
ok('about credits the original author and licence', (await about.innerText()).includes('libzonda') && (await about.innerText()).includes('AGPL'));
const links = await about.locator('a').evaluateAll((as) => as.map((a) => ({ href: a.href, rel: a.rel, target: a.target })));
ok('external links open safely', links.length === 2 && links.every((l) => l.target === '_blank' && /noopener/.test(l.rel) && l.href.startsWith('https://github.com/')), JSON.stringify(links));
ok('version from the manager shown', (await about.locator('dl .mono').innerText()).length > 0 && (await about.locator('dl .mono').innerText()) !== '-');

console.log(errors.length ? 'browser console errors/warnings:\n' + errors.join('\n') : 'browser console errors/warnings: none');
await browser.close();
process.exit(failed || errors.length ? 1 : 0);
