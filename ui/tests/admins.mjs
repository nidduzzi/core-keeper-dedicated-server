import { chromium } from 'playwright-core';
// Admins screen. Usage: BASE=... PASS=... node tests/admins.mjs   (fresh data dir)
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
const inst = await (await page.request.post(api + 'instances', { data: { name: 'Alpha', worldName: 'Home', port: 27015 }, headers: hdr })).json();
const admins = async () => (await page.request.get(api + 'admins?instance=' + inst.instance.id)).json();

await page.goto(base + '#/admins');
const sec = page.locator('section[aria-labelledby="h-admins"]');
await sec.locator('form.card').waitFor();
ok('empty state', await sec.locator('p.pad').isVisible());

const BIG = '76561198012345678'; // > 2^53: a JS number would corrupt this
await sec.locator('form.card input.mono').fill('12ab');
await sec.getByRole('button', { name: 'Add Admin', exact: true }).last().click();
ok('non-numeric id rejected', (await sec.locator('.banner-error').innerText()).includes('digits'));
await sec.locator('form.card input.mono').fill(BIG);
await sec.locator('form.card input[maxlength="60"]').fill('Alice');
await sec.getByRole('button', { name: 'Add Admin', exact: true }).last().click();
await sec.locator('tbody tr', { hasText: 'Alice' }).waitFor();
ok('large Steam ID shown exactly', (await sec.locator('tbody tr .mono').innerText()) === BIG);
const stored = await admins();
ok('server stored it exactly', stored.length === 1 && stored[0].steamIdStr === BIG && stored[0].privileges === 2, JSON.stringify(stored));

// duplicate
await sec.locator('form.card input.mono').fill(BIG);
await sec.getByRole('button', { name: 'Add Admin', exact: true }).last().click();
await sec.locator('.banner-error').waitFor();
ok('duplicate reported', (await sec.locator('.banner-error').innerText()).includes('already exists'));

// copy
await sec.getByRole('button', { name: 'Copy', exact: true }).click();
ok('copy puts the exact id on the clipboard', (await page.evaluate(() => navigator.clipboard.readText())) === BIG);

// edit note
await sec.getByRole('button', { name: 'Edit', exact: true }).click();
await page.waitForSelector('dialog[open] #ae-title');
await page.locator('dialog[open] input').fill('Alice B');
await page.locator('dialog[open]').getByRole('button', { name: 'Save', exact: true }).click();
await sec.locator('tbody tr', { hasText: 'Alice B' }).waitFor();
ok('name updated, id intact', (await admins())[0].steamIdStr === BIG && (await admins())[0].name === 'Alice B');

// delete
await sec.getByRole('button', { name: 'Delete', exact: true }).click();
await page.waitForSelector('dialog[open] #cd-title');
ok('confirm names the admin', (await page.locator('dialog[open] p').first().innerText()).includes(BIG));
await page.locator('dialog[open] .btn-danger').click();
await sec.locator('p.pad').waitFor({ state: 'visible' });
ok('removed', (await admins()).length === 0);

console.log(errors.length ? 'browser console errors/warnings:\n' + errors.join('\n') : 'browser console errors/warnings: none');
await browser.close();
process.exit(failed || errors.length ? 1 : 0);
