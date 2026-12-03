# Vendored libraries

- `alpine-csp-3.17.6.min.js` - [Alpine.js CSP build](https://alpinejs.dev/advanced/csp) 3.17.6 (`@alpinejs/csp`, file `dist/cdn.min.js`).
  Tarball integrity (from the npm registry): `sha512-QK16UCE0RKyjeq2adGJkXsnDJ86hMensjw93+BybnEgcUz4dMy+e0lhucWjCZpNoKqfiyUBqYHckwVMOCanNuQ==`
  Vendored so the panel works offline. Update by downloading the new tarball, verifying that integrity value
  against `npm view @alpinejs/csp dist.integrity`, and replacing the file (Dependabot cannot track this one).
