import { chromium } from 'playwright-core';
import { writeFileSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// Worlds screen. Usage: BASE=... PASS=... node tests/worlds.mjs   (fresh data dir)
const base = process.env.BASE || 'http://127.0.0.1:18090/ui/';
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium-browser', headless: true, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ locale: 'en-US', acceptDownloads: true, httpCredentials: { username: 'admin', password: process.env.PASS || 'testpw' }, viewport: { width: 1200, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !/status of 400/.test(m.text())) errors.push(m.type() + ': ' + m.text()); });
let failed = 0;
const ok = (name, cond, extra = '') => { if (!cond) failed++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };
const api = new URL('../api/', base).href;
const hdr = { Origin: new URL(base).origin };
const inst = await (await page.request.post(api + 'instances', { data: { name: 'Alpha', worldName: 'Home', worldIndex: 0, port: 27015 }, headers: hdr })).json();
const worlds = async () => (await page.request.get(api + 'worlds?instance=' + inst.instance.id)).json();
const sec = page.locator('section[aria-labelledby="h-worlds"]');
const row = (n) => page.locator('tbody tr', { hasText: n });

await page.goto(base + '#/worlds');
await page.waitForSelector('tbody tr');
ok('active world card', (await sec.locator('.card-head h2').innerText()).includes('Home'));
ok('not-generated notice for a fresh world', await sec.locator('.banner-warn').isVisible());

// create
await page.locator('section[aria-labelledby="h-worlds"] form').first().locator('input').first().fill('Second');
await page.locator('section[aria-labelledby="h-worlds"] form').first().locator('input[type=number]').nth(1).fill('12345');
await page.locator('section[aria-labelledby="h-worlds"] form').first().locator('select').selectOption({ label: 'Creative Mode' });
await page.locator('section[aria-labelledby="h-worlds"] form').first().getByRole('button', { name: 'Create World Save' }).click();
await page.waitForSelector('tbody tr:has-text("Second")');
let w = (await worlds()).find((x) => x.name === 'Second');
ok('world created with seed and mode', !!w && w.seed === 12345 && w.mode === 2, JSON.stringify(w));
ok('mode shown translated', (await row('Second').innerText()).includes('Creative'));

// rename
await row('Second').getByRole('button', { name: 'Rename World' }).click();
await page.waitForSelector('dialog[open] #rn-title');
await page.locator('dialog[open] input').fill('Second B');
await page.locator('dialog[open]').getByRole('button', { name: 'Save', exact: true }).click();
await page.waitForSelector('tbody tr:has-text("Second B")');
ok('renamed', !!(await worlds()).find((x) => x.name === 'Second B'));

// switch (stopped instance: no restart prompt)
await row('Second B').getByRole('button', { name: 'Switch World' }).click();
await page.waitForSelector('dialog[open] #cd-title');
ok('switch confirm names the world', (await page.locator('#cd-title').innerText()).includes('Second B'));
await page.locator('dialog[open] .btn-primary').click();
await page.waitForFunction(() => document.querySelector('section[aria-labelledby="h-worlds"] .card-head h2')?.textContent.includes('Second B'));
ok('switch makes it active', (await worlds()).find((x) => x.name === 'Second B').isActive);
const after = (await (await page.request.get(api + 'instances')).json())[0];
ok('instance record follows the switch', after.worldIndex === w.index && after.worldName === 'Second B');
ok('active world cannot be deleted from the UI', await row('Second B').getByRole('button', { name: 'Delete', exact: true }).isDisabled());

// import: a fake file; progress UI and list refresh
const dir = mkdtempSync(join(tmpdir(), 'ckw-'));
const f = join(dir, 'Imported Save.world.gzip');
writeFileSync(f, Buffer.alloc(300000, 7));
await page.locator('section[aria-labelledby="h-worlds"] input[type=file]').setInputFiles(f);
ok('placeholder follows the file name', (await page.locator('section[aria-labelledby="h-worlds"] form').nth(1).locator('input').nth(1).getAttribute('placeholder')) === 'Imported Save');
await page.getByRole('button', { name: 'Import World', exact: true }).click();
await page.waitForSelector('tbody tr:has-text("Imported Save")');
const imp = (await worlds()).find((x) => x.name === 'Imported Save');
ok('imported world listed with its size', !!imp && imp.exists && imp.sizeBytes === 300000, imp && imp.sizeBytes);

// export
const [dl] = await Promise.all([page.waitForEvent('download'), row('Imported Save').getByRole('link', { name: 'Export Save' }).click()]);
const exported = join(dir, 'out.zip');
await dl.saveAs(exported);
ok('export downloads a zip', readFileSync(exported).subarray(0, 2).toString() === 'PK', dl.suggestedFilename());

// delete
await row('Imported Save').getByRole('button', { name: 'Delete', exact: true }).click();
await page.waitForSelector('dialog[open] #cd-title');
ok('delete confirm explains backups', (await page.locator('dialog[open] p').first().innerText()).includes('backups'));
await page.locator('dialog[open] .btn-danger').click();
await page.waitForFunction(() => ![...document.querySelectorAll('tbody tr')].some((r) => r.textContent.includes('Imported Save')));
ok('deleted', !(await worlds()).find((x) => x.name === 'Imported Save'));

console.log(errors.length ? 'browser console errors/warnings:\n' + errors.join('\n') : 'browser console errors/warnings: none');
await browser.close();
process.exit(failed || errors.length ? 1 : 0);
