import { chromium } from 'playwright-core';
// Language switching test. Usage: BASE=http://127.0.0.1:18090/ui/ PASS=testpw node tests/i18n.mjs
const base = process.env.BASE || 'http://127.0.0.1:18090/ui/';
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium-browser', headless: true, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ locale: 'fr-FR', httpCredentials: { username: 'admin', password: process.env.PASS || 'testpw' } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
let failed = 0;
const ok = (name, cond, extra = '') => { if (!cond) failed++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };
const nav = (n) => page.locator('.sidebar a').nth(n).innerText();

await page.goto(base);
await page.waitForFunction(() => window.Alpine && window.Alpine.store('i18n').ready);
ok('browser language fr is detected', (await nav(1)) === 'Instances' && (await page.evaluate(() => document.documentElement.lang)) === 'fr', await nav(0));
ok('fr: nav translated', (await nav(0)) !== 'Overview' && (await nav(0)).length > 0, await nav(0));

await page.selectOption('.lang select', 'ja');
await page.waitForFunction(() => document.documentElement.lang === 'ja');
const ja = await nav(0);
ok('switch to ja updates the page without reload', /[぀-ヿ一-鿿]/.test(ja), ja);
ok('choice stored under ck_app_language', (await page.evaluate(() => localStorage.getItem('ck_app_language'))) === 'ja');

await page.reload();
await page.waitForFunction(() => window.Alpine && window.Alpine.store('i18n').ready);
ok('language persists across reload', (await page.evaluate(() => document.documentElement.lang)) === 'ja' && (await nav(0)) === ja);

await page.selectOption('.lang select', 'en');
await page.waitForFunction(() => document.documentElement.lang === 'en');
ok('en labels', (await nav(0)) === 'Overview' && (await page.locator('.sidebar a[href="#/console"]').innerText()) === 'Live Logs');
await page.goto(base + '#/instances');
ok('x-t:placeholder translates attributes', (await page.locator('[x-t\\:placeholder="uiSameAsName"]').first().getAttribute('placeholder')) === 'same as name');

// A key that only exists in en/zh falls back to English in other languages.
await page.selectOption('.lang select', 'ru');
await page.waitForFunction(() => document.documentElement.lang === 'ru');
const fallback = await page.evaluate(async () => (await import('./js/i18n.js')).t('uiNoInstancesYet'));
ok('missing key falls back to English', fallback === 'No instances yet. Create one on the Instances page.', fallback);
const interp = await page.evaluate(async () => (await import('./js/i18n.js')).t('instanceSwitchedSuccess', { name: 'X<b>' }));
ok('placeholders interpolate without HTML escaping', interp.includes('X<b>'), interp);

console.log(errors.length ? 'browser console errors/warnings:\n' + errors.join('\n') : 'browser console errors/warnings: none');
await browser.close();
process.exit(failed || errors.length ? 1 : 0);
