// Adds (or overwrites) keys in locales/en.json and locales/zh.json from the table below, keeping key order stable.
// New UI-only strings are written in en + zh; other locales fall back to en until translated.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import NEW_KEYS from './new-keys.mjs';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'locales');
for (const lng of ['en', 'zh']) {
  const p = join(dir, `${lng}.json`);
  const map = JSON.parse(readFileSync(p, 'utf8'));
  for (const [k, v] of Object.entries(NEW_KEYS)) map[k] = v[lng];
  writeFileSync(p, JSON.stringify(map, null, 2) + '\n');
}
