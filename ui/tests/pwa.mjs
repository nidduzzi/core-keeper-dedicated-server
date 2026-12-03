import { chromium } from 'playwright-core';
// PWA metadata + CSP header. Usage: BASE=... PASS=... node tests/pwa.mjs
const base = process.env.BASE || 'http://127.0.0.1:18090/ui/';
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium-browser', headless: true, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ locale: 'en-US', httpCredentials: { username: 'admin', password: process.env.PASS || 'testpw' } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
let failed = 0;
const ok = (name, cond, extra = '') => { if (!cond) failed++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };

const root = await page.request.get(new URL('/', base).href, { maxRedirects: 0 });
ok('/ redirects to the UI', root.status() === 302 && root.headers()['location'] === '/ui/');
ok('old Flutter paths are gone', (await page.request.get(new URL('/main.dart.js', base).href)).status() === 404);
const res = await page.goto(base);
await page.waitForFunction(() => window.Alpine?.store('i18n').ready);
const csp = res.headers()['content-security-policy'] || '';
ok('CSP header on the page', csp.includes("script-src 'self'") && !csp.includes('unsafe'));
ok('manifest linked', (await page.locator('link[rel=manifest]').getAttribute('href')) === 'manifest.webmanifest');
ok('theme-color set', (await page.locator('meta[name=theme-color]').getAttribute('content')) === '#b45f06');
const mres = await page.request.get(new URL('manifest.webmanifest', base).href);
ok('manifest served as manifest+json', (mres.headers()['content-type'] || '').startsWith('application/manifest+json'));
const m = await mres.json();
ok('manifest is installable-shaped', m.display === 'standalone' && m.start_url === './' && m.icons.length > 0 && m.name.length > 0);
const ires = await page.request.get(new URL(m.icons[0].src, new URL('manifest.webmanifest', base)).href);
ok('icon served', ires.ok() && (ires.headers()['content-type'] || '').startsWith('image/svg'));

// the CSP really blocks inline script
const blocked = await page.evaluate(() => new Promise((resolve) => {
  document.addEventListener('securitypolicyviolation', () => resolve(true), { once: true });
  const s = document.createElement('script'); s.textContent = 'window.__pwned = 1'; document.head.appendChild(s);
  setTimeout(() => resolve(false), 1500);
}));
ok('CSP blocks injected inline script', blocked && (await page.evaluate(() => window.__pwned)) === undefined);

const real = errors.filter((e) => !/Content Security Policy/.test(e)); // the blocked-script probe logs one on purpose
console.log(real.length ? 'browser console errors/warnings:\n' + real.join('\n') : 'browser console errors/warnings: none');
await browser.close();
process.exit(failed || real.length ? 1 : 0);
