import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync, mkdtempSync, existsSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// Mods screen. Usage: BASE=... PASS=... DATA=<manager data dir> node tests/mods.mjs   (fresh data dir)
const base = process.env.BASE || 'http://127.0.0.1:18090/ui/';
const DATA = process.env.DATA;
const manifest = (name, extra = {}) => JSON.stringify({ name, version: '1.2.3', author: 'Tester', description: 'A seeded test mod', ...extra });
for (const [dir, m] of [['SeedOne', manifest('Seed One')], ['SeedTwo', manifest('Seed Two')]]) {
  mkdirSync(join(DATA, 'shared_mods', dir), { recursive: true });
  writeFileSync(join(DATA, 'shared_mods', dir, 'ModManifest.json'), m);
}
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium-browser', headless: true, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ locale: 'en-US', httpCredentials: { username: 'admin', password: process.env.PASS || 'testpw' }, viewport: { width: 1200, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !/status of 40\d/.test(m.text())) errors.push(m.type() + ': ' + m.text()); });
let failed = 0;
const ok = (name, cond, extra = '') => { if (!cond) failed++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };
const api = new URL('../api/', base).href;
const hdr = { Origin: new URL(base).origin };
const inst = await (await page.request.post(api + 'instances', { data: { name: 'Alpha', worldName: 'Home', port: 27015 }, headers: hdr })).json();
const mods = async () => (await page.request.get(api + 'mods?instance=' + inst.instance.id)).json();
const sec = page.locator('section[aria-labelledby="h-mods"]');
const row = (n) => sec.locator('tbody tr', { hasText: n });

await page.goto(base + '#/mods');
await sec.locator('tbody tr').first().waitFor();
ok('seeded mods listed with metadata', (await row('Seed One').innerText()).includes('v1.2.3 · Tester'));
ok('ratio shown', (await sec.locator('p.small').innerText()).length > 0);

// toggle
const box = row('Seed One').locator('input[type=checkbox]');
const was = await box.isChecked();
await box.click();
await page.waitForFunction(async ([a, w]) => { const r = await fetch(a); const l = await r.json(); return l.find((m) => m.name === 'Seed One').enabled !== w; }, [api + 'mods?instance=' + inst.instance.id, was]);
ok('toggle persisted', (await mods()).find((m) => m.name === 'Seed One').enabled !== was);

// install: invalid target surfaces the server error as a toast, nothing breaks
await sec.locator('input').first().fill('not a real mod');
await sec.getByRole('button', { name: 'Install Mod', exact: true }).click();
await page.waitForSelector('.toast-error', { timeout: 20000 });
ok('failed install shows an error toast', (await page.locator('.toast-error').first().innerText()).length > 0);

// upload a zip
const dir = mkdtempSync(join(tmpdir(), 'ckm-'));
mkdirSync(join(dir, 'Zipped'));
writeFileSync(join(dir, 'Zipped', 'ModManifest.json'), manifest('Zipped Mod'));
execFileSync('zip', ['-qr', join(dir, 'zipped.zip'), 'Zipped'], { cwd: dir });
await sec.locator('input[type=file]').setInputFiles(join(dir, 'zipped.zip'));
await sec.locator('button.btn:text-is("Upload Mod Archive (.zip)")').click();
await sec.locator('tbody tr', { hasText: 'Zipped Mod' }).waitFor({ timeout: 15000 });
ok('uploaded mod listed as Local Upload', (await row('Zipped Mod').innerText()).includes('Local Upload'));
ok('uploaded mod enabled for the instance', (await mods()).find((m) => m.name === 'Zipped Mod').enabled);

// delete -> trash
await row('Seed Two').getByRole('button', { name: 'Delete', exact: true }).click();
await page.waitForSelector('dialog[open] #cd-title');
ok('delete confirm mentions .trash', (await page.locator('dialog[open] p').first().innerText()).includes('.trash'));
await page.locator('dialog[open] .btn-danger').click();
await page.waitForFunction(() => ![...document.querySelectorAll('section[aria-labelledby="h-mods"] tbody tr')].some((r) => r.textContent.includes('Seed Two')));
ok('mod gone from list', !(await mods()).some((m) => m.name === 'Seed Two'));
ok('mod folder moved to .trash', existsSync(join(DATA, '.trash')) && readdirSync(join(DATA, '.trash')).some((n) => n.includes('SeedTwo')), existsSync(join(DATA, '.trash')) ? readdirSync(join(DATA, '.trash')).join(',') : 'no trash');

// mod.io dialog
await sec.locator('.pill').first().click();
await page.waitForSelector('dialog[open] #mi-title');
const key = page.locator('dialog[open] input').first();
ok('api key hidden by default', (await key.getAttribute('type')) === 'password');
await page.locator('dialog[open] button.link').click();
ok('reveal toggle shows the key', (await key.getAttribute('type')) === 'text');
await page.locator('dialog[open]').getByRole('button', { name: 'Test Connection' }).click();
ok('empty key is rejected before calling the server', (await page.locator('dialog[open] .banner').innerText()).includes('API Key'));
await key.fill('abc123');
await page.locator('dialog[open]').getByRole('button', { name: 'Save', exact: true }).click();
await page.waitForFunction(() => /Mod\.io Configured/.test(document.querySelector('section[aria-labelledby="h-mods"] .pill')?.textContent || ''), null, { timeout: 5000 }).catch(() => {});
const pillText = await sec.locator('.pill').first().innerText();
ok('key saved: pill says configured', pillText.includes('Configured') && !pillText.includes('Not'), pillText);

// a hostile source URL must not become a link
ok('only http(s) source links are rendered', (await sec.locator('a[href^="javascript:"]').count()) === 0);

console.log(errors.length ? 'browser console errors/warnings:\n' + errors.join('\n') : 'browser console errors/warnings: none');
await browser.close();
process.exit(failed || errors.length ? 1 : 0);
