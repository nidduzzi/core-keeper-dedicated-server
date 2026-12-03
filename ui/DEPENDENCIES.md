# UI dependencies

The browser UI ships exactly two third-party files, copied at build time from npm into `vendor/` (not committed):

| Shipped file | npm package | Notes |
|---|---|---|
| `vendor/alpine-csp.min.js` | `@alpinejs/csp` 3.17.5 | Alpine's CSP build (no `eval`). Vue's reactivity core is inlined in this file. |
| `vendor/i18next.js` | `i18next` 27.2.9 | ESM build. The package has no dependencies. |

Both files are self-contained: no `import`, `export ... from`, `require()` or dynamic `import()`. Nothing is loaded from a CDN at runtime.

## Dependency chain (checked 2026-12-03)

```
@alpinejs/csp 3.17.5 -> @vue/reactivity 3.5.46 -> @vue/shared 3.5.46   (build-time only; inlined in the shipped file)
i18next 27.2.9       -> (none; the TypeScript peer is optional)
playwright-core 1.65.1 (dev only, browser tests) -> (none)
```

No package in the tree has an install script. The Vue packages are pinned exactly through `overrides` so the chain stays frozen.

## Policy

- **Exact versions only** (`.npmrc`: `save-exact`), lockfile committed (sha512 integrity for every package).
- **Cooldown**: a release must be at least 7 days old before we adopt it (Dependabot `cooldown`, see `.github/dependabot.yml`).
  Security updates are not delayed by the cooldown.
- **No lifecycle scripts**: `ignore-scripts=true`, and installs use `npm ci --ignore-scripts`.
- **`npm run check-deps`** (also run by the Docker build) fails if a range is not exact, a package has an install script or lacks integrity,
  the resolved tree differs from `deps-allowlist.json`, or a vendored file's sha256 differs from `vendor.sha256`.

## Updating

1. Pick a version that is at least 7 days old (`npm view <pkg> time`), change it in `package.json` (and the `overrides` if the Vue version changes).
2. `npm install --ignore-scripts && npm audit signatures && npm run vendor`.
3. `node scripts/check-deps.mjs --update`, then review the diff of `deps-allowlist.json` and `vendor.sha256`. Any new package needs a deliberate look.
