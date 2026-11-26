# 14 — Security and Dependency Audit

- **Verification ID:** `VER-SEC-001`
- **Audited Source Commit:** `efbc038009f891fa463a60f184ae7afaa676abb5`
- **Evidence Files:**
  - `audit/evidence/security/npm-audit.json`
  - `dist/ludo-arena/browser/index.html`
  - `audit/evidence/pwa/pwa-runtime-verification.json`
- **Overall Verdict:** `PARTIAL` — Zero production runtime dependency vulnerabilities, zero exposed secrets, zero unsafe DOM/XSS sinks, and zero third-party network calls, **but 16 moderate build-tool (`@angular/cli` transitive) advisories, strict-CSP incompatibility in production `index.html`, and local-state tampering/authorization defects (`REC-001`, `REC-002`, `REC-007`) require remediation.**

---

## 1. Dependency Vulnerability Scan (`npm audit --json`)

- **Command:** `npm audit --json`
- **Exit Code:** `1` (non-zero due to moderate devDependency advisories)
- **Scanned Packages:** `615` total (`32` `prod`, `555` `dev`, `155` `optional`, `3` `peer`)

| Severity | Total Count | Production Runtime (`dependencies` shipped to browser) | Dev / CLI Build Tooling (`devDependencies`) |
|---|---:|---:|---:|
| **Critical** | `0` | `0` | `0` |
| **High** | `0` | `0` | `0` |
| **Moderate** | **`16`** | **`0`** | **`16`** |
| **Low** | `0` | `0` | `0` |
| **Informational** | `0` | `0` | `0` |

### Root-Cause Analysis of the 16 Moderate Advisories
All 16 moderate entries trace to **two upstream advisories** inside `@angular/cli`'s `ng add` / `ng update` package-fetching chain (`pacote -> cacache / @tufjs/models -> glob / minimatch`):
1. `GHSA-3g3m-2fjr-6pw4` (`glob >=9.0.0 <=14.0.1`, CWE-400) — `AbortSignal` cancellation bypass in CLI filesystem globbing.
2. `GHSA-g3hv-75wg-m249` (`minimatch >=7.0.0 <11.0.1`, CWE-405) — Potential ReDoS amplification in glob pattern matching.

- **Runtime Exposure:** **None.** Neither `@angular/cli`, `pacote`, `glob`, nor `minimatch` is bundled into `dist/ludo-arena/browser/main-3U535OGN.js`.
- **Important Caution:** `npm audit` suggests `npm audit fix --force`, which would downgrade `@angular/cli` to `17.3.17` (a breaking 4-major-version downgrade!). Per Rule 12, **do not run `npm audit fix --force`**; track upstream `@angular/cli` 21.x updates or scoped `overrides` in Phase 08.

---

## 2. Application Security & Code Inspection Findings

| Finding ID | Category | Severity | Classification | Evidence & Analysis |
|---|---|---|---|---|
| `SEC-001` | Credentials & Secrets | Informational | PASS | Inspected all 55 tracked files, `.vscode/*`, `angular.json`, and git remotes; zero API keys, tokens, passwords, or private signing keys exist (`angular.json:6` contains only a benign CLI analytics UUID). |
| `SEC-002` | XSS & Unsafe DOM Sinks | Informational | PASS | Zero uses of `innerHTML`, `outerHTML`, `document.write`, `bypassSecurityTrust*`, `eval`, or `Function()` across all `.ts` and `.html` files. Player names edited in Setup (`[(ngModel)]="playerNames[i]"`) are rendered strictly via Angular text interpolation `{{ ... }}`, which HTML-escapes payloads automatically. |
| `SEC-003` | Third-Party Network & Privacy | Informational | PASS | Zero external scripts, fonts, CDNs, analytics beacons, or telemetry endpoints. All assets (`index.html`, JS, CSS, SVGs, manifest) are self-hosted from the application origin. |
| `SEC-004` | Strict Content Security Policy (CSP) Readiness | **Medium** | Application Security | Production build (`dist/ludo-arena/browser/index.html:13`) injects critical CSS via an inline `<style>` element **and** uses an inline DOM event attribute `<link rel="stylesheet" href="styles-RF2LNZKS.css" media="print" onload="this.media='all'">`. Deploying behind a strict CSP (`script-src 'self'; style-src 'self'`) without enabling Angular's `security.autoCsp: true` or setting `optimization.styles.inlineCritical: false` **blocks `onload` execution and leaves the application unstyled.** In addition, Angular component styles (`styles: [...]` in feature components) inject runtime `<style>` elements unless nonce/hash CSP is configured. |
| `SEC-005` | Untrusted `localStorage` Deserialization (`REC-007`, `REC-016`) | **Medium** | Local Integrity / DoS | While `JSON.parse` does not execute code, missing cross-field invariants in `isValidSave` (`app.ts:613-681`) allow crafted `localStorage['ludo-arena-save']` payloads (e.g. all players `finished: 4` with `phase: 'WAITING_FOR_ROLL'`) to trigger a **synchronous infinite `while` loop** in `GameEngine.nextTurn()` (`game-engine.ts:169-171`), causing a client-side tab Denial-of-Service, or oversized `history` arrays exhausting the 5 MB origin quota. |
| `SEC-006` | Local Action Isolation (`REC-001`, `REC-002`) | **Low (Security) / High (Game Integrity)** | Local Game Integrity | `App.selectToken` allows a human at the keyboard/screen to hijack a computer player's turn (`REC-001`), and `GameEngine.move` accepts non-authoritative dice arguments (`REC-002`). As a **local-only offline browser game**, these are **game-integrity defects**, not remote security vulnerabilities: any user controlling the browser DevTools runtime inherently controls memory, `localStorage`, and `crypto.getRandomValues`. |

---

## 3. Trust-Boundary Disclosure & Future Online Architecture Requirements

Per P00.12:
- **Local Trust Boundary:** Client-side locks (`DiceProbabilityService.locked`, `AnimationCoordinatorService.sessionEpoch`) and `crypto.getRandomValues()` ensure **statistical fairness and UI concurrency safety** for honest local play, **not** anti-cheat protection against a user inspecting or modifying their own browser runtime.
- **Requirements for Future Online Multiplayer (Phase 10 — Do Not Implement in Phase 00):**
  1. **Server-Authoritative Engine:** `GameEngine` and CSPRNG dice generation must execute exclusively on a trusted backend service; clients submit only authenticated intent commands (`REQUEST_ROLL`, `SELECT_TOKEN { matchId, turnSeq, tokenIndex }`).
  2. **Cryptographic Session & Turn Binding:** Authenticate each player seat with server-verified session/JWT tokens so Player A cannot submit moves for Player B or a server bot.
  3. **Idempotency & Rate Limiting:** Enforce monotonic `turnSequence` numbers and per-connection rate limits over WebSockets/SSE.
  4. ** Asymmetric Mode Consent:** Require explicit signed lobby opt-in whenever non-Classic dice weights are selected in online custom rooms; restrict ranked matchmaking strictly to server-enforced Classic (`1/6`) fairness.
