# 01 — Environment Baseline

- **Verification ID:** `VER-ENV-001`
- **Timestamp:** `2026-11-26T01:16:03+05:30`
- **Audited Source Commit:** `efbc038009f891fa463a60f184ae7afaa676abb5`
- **Audit Branch:** `audit/phase-00-baseline`
- **Evidence File:** `audit/evidence/environment/environment-snapshot.json`
- **Status:** `PASS`

---

## 1. Host & Runtime Specifications

| Component | Verified Value | Compatibility Assessment |
|---|---|---|
| Operating System | Microsoft Windows NT 10.0.26300.0 (x64) | Supported |
| Processor | 13th Gen Intel Core i5-13420H (8 physical cores / 12 logical processors) | Capable reference hardware |
| Physical Memory | 16,869,122,048 bytes (16.0 GiB) | Sufficient for build, headless Chrome, and simulation workloads |
| Shell | Windows PowerShell 5.1 | Supported (requires quoting `'--'` when forwarding flags via `npm test`) |
| Node.js Runtime | `v20.20.0` (win32-x64) | **Compatible** — satisfies Angular 21 engine range `^20.19.0 \|\| ^22.12.0 \|\| >=24.0.0` |
| Package Manager | `npm 11.12.1` | **Exact match** to `"packageManager": "npm@11.12.1"` in `package.json` |
| Installed Browsers | Google Chrome (`chrome.exe`) & Microsoft Edge (`msedge.exe`) | Available for headless Chromium rendering, responsive screenshots, and PWA verification |

---

## 2. Package Engine Matrix Verification

Verified directly from installed `node_modules/*/package.json` (`audit/evidence/dependencies/package-engines.json`):

| Package | Installed Version | Required `engines.node` | Required `engines.npm` | Host Status |
|---|---|---|---|---|
| `@angular/core` | `21.2.26` | `^20.19.0 \|\| ^22.12.0 \|\| >=24.0.0` | — | PASS (`v20.20.0`) |
| `@angular/cli` | `21.2.30` | `^20.19.0 \|\| ^22.12.0 \|\| >=24.0.0` | `^6.11.0 \|\| ^7.5.6 \|\| >=8.0.0` | PASS (`11.12.1`) |
| `@angular/build` | `21.2.30` | `^20.19.0 \|\| ^22.12.0 \|\| >=24.0.0` | `^6.11.0 \|\| ^7.5.6 \|\| >=8.0.0` | PASS |
| `@angular/service-worker` | `21.2.26` | `^20.19.0 \|\| ^22.12.0 \|\| >=24.0.0` | — | PASS |
| `typescript` | `5.9.3` | `>=14.17` | — | PASS |
| `vitest` | `4.1.12` | `^20.0.0 \|\| ^22.0.0 \|\| >=24.0.0` | — | PASS |
| `jsdom` | `27.4.0` | `^20.19.0 \|\| ^22.12.0 \|\| >=24.0.0` | — | PASS |

---

## 3. Operational Environment Observations & Constraints

1. **Windows Native Addon File Locks During `npm ci`:**
   - Pre-existing background dev servers (`ng serve`, PID `15784`, and child `esbuild.exe --service`, PID `7524`) memory-map native binaries (`@esbuild/win32-x64/esbuild.exe` and `@lmdb/lmdb-win32-x64/node.napi.node`) on Windows NTFS.
   - Running `npm ci` while `ng serve` is active fails with `EPERM (-4048) syscall unlink` (`audit/evidence/dependencies/npm-ci-attempt1-eperm.txt`, `npm-ci-attempt2-lmdb-eperm.txt`).
   - Running `npm install` (preserving `package-lock.json` with zero diff) and `npm ci --dry-run` both succeeded with exit code `0`. In clean CI runners (Linux/Windows with no running `ng serve`), `npm ci` has no lock contention.
2. **PowerShell `--` Argument Parsing (`REC-031`):**
   - `README.md:18` documents `npm test -- --watch=false`. In Windows PowerShell 5.1, the bare `--` token is consumed by PowerShell's parser before reaching `npm`, causing `npm 11.12.1` to emit `npm warn Unknown cli config "--watch"` and invoke `ng test` without `--watch=false`.
   - Using `npx ng test --watch=false` or `npm test '--' --watch=false` passes `--watch=false` reliably across PowerShell and POSIX shells.
3. **Interactive Chrome DevTools MCP vs Headless Chrome:**
   - Interactive Chrome remote debugging (`DevToolsActivePort`) was not enabled in the user's desktop Chrome profile (`8c4d48ce-53ac-4699-a163-58b86899bbae`).
   - Per Section 8, an isolated headless Chrome verification script (`audit/scripts/run-browser-audit.mjs` using `playwright-core` against the local `C:\Program Files\Google\Chrome\Application\chrome.exe` binary and `http://127.0.0.1:4310`) was used to render all viewports, capture genuine PNG screenshots, and verify service-worker offline startup without touching the user's browser profile.
