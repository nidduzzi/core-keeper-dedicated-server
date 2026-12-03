import { chromium } from 'playwright-core';
import http from 'node:http';
// Discord screen against a fake webhook receiver. Usage: BASE=... PASS=... node tests/discord.mjs  (fresh data dir)
const base = process.env.BASE || 'http://127.0.0.1:18090/ui/';
const received = [];
const hook = http.createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { received.push(JSON.parse(b)); res.writeHead(204); res.end(); }); });
await new Promise((r) => hook.listen(0, '127.0.0.1', r));
const hookUrl = `http://127.0.0.1:${hook.address().port}/hook`;

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium-browser', headless: true, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ locale: 'en-US', httpCredentials: { username: 'admin', password: process.env.PASS || 'testpw' }, viewport: { width: 1200, height: 1100 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !/status of 40\d/.test(m.text())) errors.push(m.type() + ': ' + m.text()); });
let failed = 0;
const ok = (name, cond, extra = '') => { if (!cond) failed++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };
const api = new URL('../api/', base).href;
const hdr = { Origin: new URL(base).origin };
const inst = await (await page.request.post(api + 'instances', { data: { name: 'Alpha', worldName: 'Home', port: 27015, password: 'keepme' }, headers: hdr })).json();
const id = inst.instance.id;
const cfg = async () => (await page.request.get(api + 'config?instance=' + id)).json();

await page.goto(base + '#/discord');
const sec = page.locator('section[aria-labelledby="h-discord"]');
await sec.locator('.event').first().waitFor();
ok('five events from the server defaults', (await sec.locator('.event').count()) === 5);
ok('event titles translated', (await sec.locator('.event h3').first().innerText()).includes('Server Online'));
ok('webhook URL masked by default', (await sec.locator('input[autocomplete="off"]').first().getAttribute('type')) === 'password');

// test button before a URL is set
await sec.getByRole('button', { name: 'Send Test Notification' }).click();
ok('test without URL explains itself', (await sec.locator('.banner').first().innerText()).includes('webhook URL'));

await sec.locator('input[autocomplete="off"]').first().fill(hookUrl);
await sec.locator('input[maxlength="80"]').fill('Test Bot');
await sec.getByRole('button', { name: 'Send Test Notification' }).click();
await sec.locator('.banner-ok').waitFor({ timeout: 15000 });
ok('fake webhook received the test with the bot name', received.length === 1 && received[0].username === 'Test Bot', JSON.stringify(received[0] && received[0].username));
ok('success text built from fields', /Test message sent \(\d+ ms\)/.test(await sec.locator('.banner-ok').innerText()));

// variable chip inserts at the caret
const ev = sec.locator('.event').nth(3); // player_join
const ta = ev.locator('textarea');
await ta.fill('Hello ');
await ta.focus();
await ev.getByRole('button', { name: '{player_name}' }).click();
ok('chip inserts the variable', (await ta.inputValue()) === 'Hello {player_name}', await ta.inputValue());
ok('chips match the event (no game_id on player_join)', (await ev.locator('.chip').allInnerTexts()).join() === '{player_name},{server_name}');

// invalid colour blocks save
const color = ev.locator('input.mono');
await color.fill('red');
await sec.getByRole('button', { name: 'Save', exact: true }).click();
ok('invalid colour is rejected', (await sec.locator('.banner-error').first().innerText()).includes('#2ECC71'));
await color.fill('#112233');
ok('colour swatch follows the hex text', (await ev.locator('input[type=color]').inputValue()) === '#112233');

// enable + save; other config untouched
await sec.locator('.card').first().locator('input[type=checkbox]').first().check();
await sec.getByRole('button', { name: 'Save', exact: true }).click();
await page.waitForSelector('.toast-ok');
const c = await cfg();
ok('discord settings saved', c.discord.enabled && c.discord.webhookUrl === hookUrl && c.discord.messages.player_join.color === '#112233' && c.discord.messages.player_join.description === 'Hello {player_name}');
ok('save did not touch other settings', c.password === 'keepme');

// reset restores the server's default
await ev.getByRole('button', { name: 'Reset to Default' }).click();
ok('reset restores default template', (await ta.inputValue()).includes('has joined the server') && (await color.inputValue()) === '#3498DB');

console.log(errors.length ? 'browser console errors/warnings:\n' + errors.join('\n') : 'browser console errors/warnings: none');
await browser.close(); hook.close();
process.exit(failed || errors.length ? 1 : 0);
