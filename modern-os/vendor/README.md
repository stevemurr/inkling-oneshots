# Vendored Wanix runtime

These assets are vendored from [wanix.dev](https://wanix.dev) (tractordev/wanix, MIT License)
so that Inkling OS's Terminal and File Browser work offline, without a CDN dependency.

| File | Source | Approx. size |
| ---- | ------ | ------------ |
| `wanix.min.js` | `wanix@0.4.0-rc2/dist/wanix.min.js` (npm, jsdelivr) | ~532 KB |
| `wanix.wasm` | `wanix@0.4.0-rc2/dist/wanix.wasm` (npm, jsdelivr) | ~3.6 MB |
| `rc.wasm` | `wanix-extras@0.4.0-rc2/dist/rc.wasm` (npm, jsdelivr) | ~7.0 MB |

Upstream license: MIT — Copyright (c) 2023 Jeff Lindsay. See
https://github.com/tractordev/wanix — https://github.com/tractordev/wanix-extras

To update, download the same files from the latest releases of both packages and
replace them here.
