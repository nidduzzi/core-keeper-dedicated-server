// Supply-chain guard. Fails when the dependency tree drifts from what was reviewed.
//   node scripts/check-deps.mjs            verify
//   node scripts/check-deps.mjs --update   rewrite deps-allowlist.json and vendor.sha256 (review the diff!)
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FILES, sha256, isSelfContained } from './vendor.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const update = process.argv.includes('--update');
const errors = [];

const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
const EXACT = /^\d+\.\d+\.\d+$/;

for (const [section, deps] of Object.entries({ ...{ dependencies: pkg.dependencies, devDependencies: pkg.devDependencies, overrides: pkg.overrides } })) {
  for (const [name, range] of Object.entries(deps || {})) {
    if (!EXACT.test(range)) errors.push(`${section}.${name} is "${range}", not an exact version`);
  }
}

const tree = [];
for (const [path, p] of Object.entries(lock.packages)) {
  if (!path) continue;
  const name = path.replace(/^.*node_modules\//, '');
  if (!p.integrity) errors.push(`${name}: no integrity hash in lockfile`);
  if (p.hasInstallScript) errors.push(`${name}: has an install script`);
  if (!/^https:\/\/registry\.npmjs\.org\//.test(p.resolved || '')) errors.push(`${name}: not resolved from registry.npmjs.org`);
  tree.push(`${name}@${p.version}`);
}
tree.sort();

const allowPath = join(root, 'deps-allowlist.json');
if (update) writeFileSync(allowPath, JSON.stringify(tree, null, 2) + '\n');
else {
  const allowed = existsSync(allowPath) ? JSON.parse(read('deps-allowlist.json')) : [];
  for (const t of tree) if (!allowed.includes(t)) errors.push(`${t}: not in deps-allowlist.json (review it, then --update)`);
  for (const t of allowed) if (!tree.includes(t)) errors.push(`${t}: in allowlist but no longer in the tree`);
}

if (existsSync(join(root, 'vendor'))) {
  const sums = FILES.map((f) => {
    const p = join(root, f.to);
    if (!existsSync(p)) { errors.push(`${f.to} missing (run npm run vendor)`); return null; }
    if (!isSelfContained(readFileSync(p, 'utf8'))) errors.push(`${f.to} imports/requires another module`);
    return `${sha256(p)}  ${f.to}`;
  }).filter(Boolean);
  const sumPath = join(root, 'vendor.sha256');
  if (update) writeFileSync(sumPath, sums.join('\n') + '\n');
  else {
    const want = existsSync(sumPath) ? read('vendor.sha256').trim().split('\n') : [];
    for (const s of sums) if (!want.includes(s)) errors.push(`vendor checksum mismatch: ${s}`);
  }
} else if (!update) {
  errors.push('vendor/ missing (run npm run vendor)');
}

if (errors.length) { console.error(errors.map((e) => 'FAIL ' + e).join('\n')); process.exit(1); }
console.log(update ? 'allowlist and vendor.sha256 updated' : `ok: ${tree.length} packages, all exact, no install scripts, vendor files match`);
