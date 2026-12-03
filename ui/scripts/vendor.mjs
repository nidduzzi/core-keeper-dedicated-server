// Copies the two self-contained dist files we ship from node_modules into vendor/.
// Run after `npm ci --ignore-scripts`. Refuses files that import or require anything,
// so the shipped UI can never silently grow a runtime dependency.
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const FILES = [
  { from: 'node_modules/@alpinejs/csp/dist/cdn.min.js', to: 'vendor/alpine-csp.min.js' },
  { from: 'node_modules/i18next/dist/esm/i18next.js', to: 'vendor/i18next.js' },
];
export const sha256 = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
export const isSelfContained = (src) =>
  !/^\s*(import|export)\b[^\n]*\bfrom\b/m.test(src) && !/\brequire\(|\bimport\(/.test(src);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(join(root, 'vendor'), { recursive: true });
  for (const f of FILES) {
    const src = join(root, f.from);
    if (!isSelfContained(readFileSync(src, 'utf8'))) {
      console.error(`${f.from} imports/requires another module; refusing to ship it`);
      process.exit(1);
    }
    copyFileSync(src, join(root, f.to));
    console.log(`${f.to}  ${sha256(join(root, f.to))}`);
  }
}
