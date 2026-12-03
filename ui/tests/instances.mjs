import { chromium } from 'playwright-core';
import { existsSync, readdirSync } from 'node:fs';
// Instance edit/delete/restart. Usage: BASE=... PASS=... DATA=<manager data dir> node tests/instances.mjs  (fresh data dir)
const base = process.env.BASE || 'http://127.0.0.1:18090/ui/';
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium-browser', headless: true, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ locale: 'en-US', httpCredentials: { username: 'admin', password: process.env.PASS || 'testpw' }, viewport: { width: 1200, height: 800 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !/status of 400/.test(m.text())) errors.push(m.type() + ': ' + m.text()); });
let failed = 0;
const ok = (name, cond, extra = '') => { if (!cond) failed++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };
const api = new URL('../api/', base).href;
const hdr = { Origin: new URL(base).origin };
const list = async () => (await page.request.get(api + 'instances')).json();
await page.request.post(api + 'instances', { data: { name: 'Alpha', worldName: 'Home', networkMode: 'direct', password: 'pw', worldIndex: 4, maxPlayers: 10, port: 27015 }, headers: hdr });
await page.request.post(api + 'instances', { data: { name: 'Beta', worldName: 'B', networkMode: 'sdr', port: 27025 }, headers: hdr });

await page.goto(base + '#/instances');
await page.waitForSelector('tbody tr');
const rowOf = (n) => page.locator('tbody tr', { hasText: n });
ok('both instances listed', (await page.locator('tbody tr').count()) === 2);

await rowOf('Alpha').getByRole('button', { name: 'Edit', exact: true }).click();
await page.waitForSelector('dialog[open] #ei-title');
ok('edit dialog prefilled', (await page.locator('dialog[open] input').first().inputValue()) === 'Alpha');
await page.locator('dialog[open] input').first().fill('Alpha 2');
await page.locator('dialog[open] input[type=number]').nth(1).fill('6');
await page.locator('dialog[open]').getByRole('button', { name: 'Save', exact: true }).click();
await page.waitForSelector('.toast-ok');
ok('saved toast', (await page.locator('.toast-ok').first().innerText()).includes('saved'));
const alpha = (await list()).find((i) => i.name === 'Alpha 2');
ok('name and max players updated', !!alpha && alpha.maxPlayers === 6);
ok('fields the dialog does not own are untouched', alpha && alpha.password === 'pw' && alpha.worldIndex === 4 && alpha.worldName === 'Home' && alpha.port === 27015, JSON.stringify(alpha && { pw: alpha.password, wi: alpha.worldIndex, wn: alpha.worldName }));

// port conflict surfaces in the dialog
await rowOf('Alpha 2').getByRole('button', { name: 'Edit', exact: true }).click();
await page.waitForSelector('dialog[open] #ei-title');
await page.locator('dialog[open] input[type=number]').first().fill('27025');
await page.locator('dialog[open]').getByRole('button', { name: 'Save', exact: true }).click();
await page.waitForSelector('dialog[open] .banner-error');
ok('port conflict shown in dialog', (await page.locator('dialog[open] .banner-error').innerText()).includes('27025'));
await page.keyboard.press('Escape');
ok('Esc closes edit dialog', (await page.locator('dialog[open]').count()) === 0);

// delete: confirm dialog explains the trash, cancel keeps, confirm removes
await rowOf('Beta').getByRole('button', { name: 'Delete', exact: true }).click();
await page.waitForSelector('dialog[open] #cd-title');
ok('delete confirm mentions .trash', (await page.locator('dialog[open] p').first().innerText()).includes('.trash'));
await page.locator('dialog[open]').getByRole('button', { name: 'Cancel', exact: true }).click();
ok('cancel keeps the instance', (await list()).length === 2);
await rowOf('Beta').getByRole('button', { name: 'Delete', exact: true }).click();
await page.waitForSelector('dialog[open] #cd-title');
await page.locator('dialog[open] .btn-danger').click();
await page.waitForFunction(() => document.querySelectorAll('tbody tr').length === 1);
ok('instance removed from list', (await list()).length === 1);
if (process.env.DATA) {
  const trash = process.env.DATA + '/.trash';
  ok('data moved to .trash, not deleted', existsSync(trash) && readdirSync(trash).length === 1, existsSync(trash) ? readdirSync(trash).join(',') : 'no trash dir');
}

// running instance: delete disabled, restart enabled only when running
ok('restart disabled while stopped', await rowOf('Alpha 2').getByRole('button', { name: 'Restart Server' }).isDisabled());

console.log(errors.length ? 'browser console errors/warnings:\n' + errors.join('\n') : 'browser console errors/warnings: none');
await browser.close();
process.exit(failed || errors.length ? 1 : 0);
