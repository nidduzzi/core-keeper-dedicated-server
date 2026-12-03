// One-off migration helper: extracts the translation maps from the Flutter app's Dart file into
// locales/<lng>.json. Kept so the extraction is reproducible and reviewable.
//   node scripts/extract-locales.mjs ../web/lib/l10n/app_localizations.dart
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const src = readFileSync(process.argv[2], 'utf8').split('\n');
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'locales');
const unescape = (s) => s.replace(/\\(n|'|"|\\|\$)/g, (_, c) => (c === 'n' ? '\n' : c));
let lng = null, map = null;
const finish = () => { if (lng) writeFileSync(join(out, `${lng}.json`), JSON.stringify(map, null, 2) + '\n'); };
for (const line of src) {
  let m = line.match(/^ {4}'([a-z]{2})': \{\s*$/);
  if (m) { finish(); lng = m[1]; map = {}; continue; }
  if (!lng) continue;
  if (/^ {2}\};\s*$/.test(line)) { finish(); lng = null; continue; }
  m = line.match(/^\s*'([A-Za-z0-9_]+)':\s*'(.*)',\s*$/);
  if (m) map[m[1]] = unescape(m[2]);
}
