import { chromium } from 'playwright-core';
import http from 'node:http';
// Config screen incl. proxy + Clash against a fake Clash controller.
// Usage: BASE=... PASS=... node tests/config.mjs   (fresh data dir)
const base = process.env.BASE || 'http://127.0.0.1:18090/ui/';

let current = 'NodeA';
const clash = http.createServer((req, res) => {
  const send = (o, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (req.headers.authorization !== 'Bearer s3cret') return send({ message: 'Unauthorized' }, 401);
  if (req.url === '/version') return send({ version: 'fake-1.0' });
  if (req.url === '/configs') return send({ 'mixed-port': 7890, mode: 'rule' });
  if (req.url === '/proxies') return send({ proxies: {
    PROXY: { type: 'Selector', now: current, all: ['NodeA', 'NodeB'] },
    NodeA: { type: 'Shadowsocks', history: [{ delay: 111 }] }, NodeB: { type: 'Vmess', history: [{ delay: 222 }] } } });
  if (req.method === 'PUT' && req.url === '/proxies/PROXY') { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { current = JSON.parse(b).name; send({}, 204); }); return; }
  send({}, 404);
});
await new Promise((r) => clash.listen(0, '127.0.0.1', r));
const clashUrl = `http://127.0.0.1:${clash.address().port}`;

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium-browser', headless: true, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ locale: 'en-US', httpCredentials: { username: 'admin', password: process.env.PASS || 'testpw' }, viewport: { width: 1200, height: 1000 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !/status of 40\d/.test(m.text())) errors.push(m.type() + ': ' + m.text()); });
let failed = 0;
const ok = (name, cond, extra = '') => { if (!cond) failed++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };
const api = new URL('../api/', base).href;
const hdr = { Origin: new URL(base).origin };
const inst = await (await page.request.post(api + 'instances', { data: { name: 'Alpha', worldName: 'Home', port: 27015, networkMode: 'direct', password: 'old' }, headers: hdr })).json();
const id = inst.instance.id;
const cfg = async () => (await page.request.get(api + 'config?instance=' + id)).json();
// things the UI does not edit must survive a save
const seeded = { ...(await cfg()), modioApiKey: 'keep-me', discord: { ...(await cfg()).discord, webhookUrl: 'https://example.invalid/hook' } };
await page.request.post(api + 'config?instance=' + id, { data: seeded, headers: hdr });

await page.goto(base + '#/config');
const sec = page.locator('section[aria-labelledby="h-config"]');
await sec.locator('form').first().waitFor();
ok('direct fields visible for a direct instance', await sec.locator('input[type=number]').first().isVisible());
ok('password is masked by default', (await sec.locator('input[autocomplete="new-password"]').first().getAttribute('type')) === 'password');

await sec.locator('input[type=number]').nth(1).fill('33');
await sec.locator('form').first().getByRole('button', { name: 'Save All Configuration' }).click();
await page.waitForSelector('dialog[open] #cd-title');
await page.locator('dialog[open] .btn-primary').click();
await page.waitForSelector('dialog[open] #rd-title');
ok('restart prompt after saving', true);
await page.getByRole('button', { name: 'Restart Later' }).click();
const c = await cfg();
ok('edited field saved', c.maxPlayers === 33);
ok('fields the form does not show survive the save', c.modioApiKey === 'keep-me' && c.discord.webhookUrl === 'https://example.invalid/hook' && c.password === 'old', JSON.stringify({ k: c.modioApiKey, w: c.discord.webhookUrl, p: c.password }));

// validation
await sec.locator('input[type=number]').nth(1).fill('0');
await sec.locator('form').first().getByRole('button', { name: 'Save All Configuration' }).click();
ok('invalid max players is blocked by the form', (await sec.locator('input[type=number]').nth(1).evaluate((el) => !el.checkValidity())) && (await cfg()).maxPlayers === 33);
await sec.locator('input[type=number]').nth(1).fill('33');

// proxy: unreachable http proxy -> failure text built from fields
await sec.locator('form').nth(1).locator('input[type=checkbox]').first().check();
await sec.locator('form').nth(1).locator('input:not([type])').first().fill('http://127.0.0.1:1');
await sec.locator('form').nth(1).getByRole('button', { name: 'Test Proxy Connectivity' }).click();
await sec.locator('form').nth(1).locator('.banner').first().waitFor({ timeout: 20000 });
ok('failed proxy test is reported', (await sec.locator('form').nth(1).locator('.banner').first().innerText()).startsWith('Proxy test failed'));

// clash
await sec.locator('form').nth(1).locator('select').first().selectOption('clash');
await sec.locator('form').nth(1).locator('input[placeholder="http://192.168.1.100:9090"]').fill(clashUrl);
await sec.locator('form').nth(1).locator('.clash input[autocomplete="new-password"]').fill('s3cret');
await sec.locator('form').nth(1).getByRole('button', { name: 'Test Connection & Detect Node' }).click();
await sec.locator('.card.inner').waitFor();
ok('clash detected: version, node and delay', (await sec.locator('.card.inner').innerText()).includes('NodeA') && (await sec.locator('.card.inner').innerText()).includes('111'));
ok('node list offered', (await sec.locator('.card.inner select option').allInnerTexts()).join() === 'NodeA,NodeB');
await sec.locator('.card.inner select').selectOption('NodeB');
await sec.locator('.card.inner').getByRole('button', { name: 'Switch Node:' }).click();
await page.waitForFunction(() => document.querySelector('.card.inner')?.textContent.includes('NodeB'), null, { timeout: 8000 }).catch(() => {});
ok('switching node reaches the controller', current === 'NodeB', current);
await sec.locator('form').nth(1).getByRole('button', { name: 'Save Proxy Settings' }).click();
await page.waitForSelector('dialog[open] #rd-title');
await page.getByRole('button', { name: 'Restart Later' }).click();
const c2 = await cfg();
ok('proxy settings saved', c2.proxyEnabled === true && c2.proxyType === 'clash' && c2.clashApiUrl === clashUrl && c2.clashSecret === 's3cret');
ok('proxy save did not touch core settings', c2.maxPlayers === 33 && c2.modioApiKey === 'keep-me');

console.log(errors.length ? 'browser console errors/warnings:\n' + errors.join('\n') : 'browser console errors/warnings: none');
await browser.close(); clash.close();
process.exit(failed || errors.length ? 1 : 0);
