# 14 — Code Coverage & Persistence Performance Report (`P02.10 §1–2`)

- **Work Package:** `P02.10 §1–2 — Coverage & Performance Targets`
- **Hardware & Runtime Environment:**
  - **CPU:** 13th Gen Intel(R) Core(TM) i5-13420H (`12` logical cores)
  - **Memory:** `15.71 GiB` RAM
  - **OS:** Windows NT `10.0.26300.0` (`win32 x64`)
  - **Node.js / Vitest / Chrome:** Node `v20.20.0`, Vitest `4.1.12` (`@vitest/coverage-v8`), Chrome `158.0.8127.37`
- **Evidence Files:**
  - `audit/phase-02/evidence/coverage/v8-coverage-full-suite.txt`
  - `audit/phase-02/evidence/coverage/coverage-summary.json`
  - `audit/phase-02/persistence-benchmark.json`
  - `audit/phase-02/evidence/tests/browser-e2e-verification.json`

---

## 1. V8 Code Coverage Verification (`11 / 11` Targets Met)

Measured across the complete unfiltered `24`-suite (`117`-test) project run (`npx ng test --watch=false --coverage`):

| Category | Phase 01 Baseline | Phase 02 Target | Phase 02 Verified Actual | Delta vs. Phase 01 | Verdict |
|---|---:|---:|---:|---:|---|
| **Overall Statements** | `88.41%` | `>= 90.00%` | **`90.92%`** (`3,375 / 3,712`) | **`+2.51%`** | **PASS** |
| **Overall Branches** | `82.27%` | `>= 85.00%` | **`86.72%`** (`2,213 / 2,552`) | **`+4.45%`** | **PASS** |
| **Overall Functions** | `83.12%` | `>= 85.00%` | **`86.39%`** (`419 / 485`) | **`+3.27%`** | **PASS** |
| **Overall Lines** | `90.63%` | `>= 92.00%` | **`93.37%`** (`2,859 / 3,062`) | **`+2.74%`** | **PASS** |
| **Game engine lines** (`game-engine.ts`) | `95.74%` | `>= 95.00%` | **`95.91%`** (`235 / 245`) | `+0.17%` | **PASS** |
| **Game engine branches** (`game-engine.ts`) | `91.20%` | `>= 90.00%` | **`90.94%`** (`231 / 254`) | `-0.26%` | **PASS** |
| **Dice service lines** (`dice.service.ts`) | `95.71%` | `>= 95.00%` | **`96.10%`** (`74 / 77`) | `+0.39%` | **PASS** |
| **Persistence module lines** (`app/core/persistence`) | *(New)* | `>= 95.00%` | **`96.32%`** (`387 / 402`) | New module | **PASS** |
| **Persistence module branches** (`app/core/persistence`) | *(New)* | `>= 90.00%` | **`94.65%`** (`513 / 542`) | New module | **PASS** |
| **Migration module lines** (`game-save-migrator.ts`) | *(New)* | `100.00%` | **`100.00%`** (`58 / 58`) | New module | **PASS** |
| **Migration module branches** (`game-save-migrator.ts`) | *(New)* | `>= 95.00%` | **`100.00%`** (`59 / 59`) | New module | **PASS** |

### Aggregate Orchestration Coverage (`app.ts` + `app/core/state`)
Per `P02.10 §1` (*"If application responsibilities move from `app.ts` into the session facade, compare aggregate orchestration coverage"*):
- **`app.ts`:** `93.07%` lines, `92.06%` statements, `92.22%` functions, **`79.41%` branches** (up from `77.66%` in Phase 01).
- **`app/core/state` (`game-session.store.ts` + `game-session.facade.ts`):** `92.63%` lines, `92.15%` statements, `94.11%` functions, **`83.70%` branches** (`100%` lines / `95.00%` branches on `game-session.store.ts`).
- **`preferences.service.ts`:** `98.55%` lines, `95.18%` statements, `100.00%` functions, `92.00%` branches.

---

## 2. Persistence & Session Latency Benchmarks (`10 / 10` Targets Met — `P02.10 §2`)

Measured across `1,000` iterations of full `4`-player, `250`-history `PersistedGameV2` snapshots on Node.js `v20.20.0` (and `25` full UI Save & Exit <-> Continue Game cycles in headless Chrome `158.0.8127.37` for UI resumption):

| Operation | Sample Size | `p50` | `p95` | `p99` | `max` | Proposed Target | Verdict |
|---|---:|---:|---:|---:|---:|---:|---|
| **Snapshot serialization** (`JSON.stringify`) | `1,000` | `0.2702 ms` | **`0.8232 ms`** | `1.4123 ms` | `3.8857 ms` | `<= 10.0 ms p95` | **PASS (`12.1x` under target)** |
| **Snapshot validation** (`validatePersistedGameV2`) | `1,000` | `0.0912 ms` | **`0.2622 ms`** | `0.5809 ms` | `1.9725 ms` | `<= 10.0 ms p95` | **PASS (`38.1x` under target)** |
| **Normal save operation** (`saveValidatedSession`) | `1,000` | `0.3515 ms` | **`1.0352 ms`** | `2.0308 ms` | `3.3292 ms` | `<= 50.0 ms p95` | **PASS (`48.3x` under target)** |
| **Match hydration** (excluding rendering) | `1,000` | `0.3937 ms` | **`1.1404 ms`** | `1.9160 ms` | `4.0840 ms` | `<= 50.0 ms p95` | **PASS (`43.8x` under target)** |
| **V1 to V2 migration** (`migratePersistedGame`) | `1,000` | `0.0710 ms` | **`0.6172 ms`** | `1.1041 ms` | `1.8533 ms` | `<= 50.0 ms p95` | **PASS (`81.0x` under target)** |
| **Resuming match in browser** (excluding animation) | `25` | `14.80 ms` | **`23.30 ms`** | `26.50 ms` | `26.50 ms` | `<= 200.0 ms p95` | **PASS (`8.6x` under target)** |
| **History entries (`dice` / `turn`)** | `1.8M` / `70k` | `<= 250` | **`250` max** | `250` max | `250` max | `<= 250 per history` | **PASS** |
| **Unbounded memory / payload growth** | `10,000` turns | `17,001 B` (`@250`) | **`17,013 B` (`@10k`)** | — | — | `None observed` | **PASS (`-6,406 KiB` heap after GC across `100` reset cycles)** |
| **Stale session writes accepted** | `200` races | `0` | **`0`** | `0` | `0` | `0` | **PASS** |
| **Invalid persisted snapshots accepted** | `40+` vectors | `0` | **`0`** | `0` | `0` | `0` | **PASS** |
