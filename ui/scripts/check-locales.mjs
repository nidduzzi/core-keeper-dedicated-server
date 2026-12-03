// Locale sanity check (run in CI): every locale is valid flat JSON of strings, has no keys that en lacks,
// and uses the same {placeholders} as English. Missing keys are allowed: they fall back to English.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'locales');
const load = (f) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
const ph = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
const en = load('en.json');
const errors = [];
let missing = 0;
for (const f of readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
  const map = load(f);
  for (const [k, v] of Object.entries(map)) {
    if (typeof v !== 'string') errors.push(`${f}: ${k} is not a string`);
    else if (!(k in en)) errors.push(`${f}: ${k} does not exist in en.json`);
    else if (ph(v) !== ph(en[k])) errors.push(`${f}: ${k} placeholders {${ph(v)}} differ from en {${ph(en[k])}}`);
  }
  const m = Object.keys(en).filter((k) => !(k in map)).length;
  missing += m;
  console.log(`${f}: ${Object.keys(map).length} keys, ${m} fall back to en`);
}
if (errors.length) { console.error(errors.map((e) => 'FAIL ' + e).join('\n')); process.exit(1); }
console.log(`ok (${missing} fallbacks in total)`);
