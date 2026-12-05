# 20 — Production Bundle & Total Asset Payload Optimization Report (`P05.12`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 05
- **Raw Evidence:** `audit/phase-05/bundle-comparison.json`, `audit/phase-05/evidence/build/npm-run-build-after.txt`

---

## 1. Initial Bundle & Lazy Chunk Comparison (`<= 480 kB` Stretch Target Crushed!)

Even after introducing the complete Phase 05 design system, accessible dialog controller, `PwaInstallService`, redesigned Home/Setup/Settings/Rules/Winner UI, and upgraded board/player panels, **the Phase 05 initial production bundle is `-36.81 kB` SMALLER than Phase 04**:

| Bundle Metric | Phase 03 | Phase 04 Baseline | **Phase 05 Final** | Delta vs Phase 04 | Mandatory / Stretch Gate |
|---|---:|---:|---:|---:|---|
| **Initial total (raw)** | `496.14 kB` | `476.07 kB` | **`439.26 kB`** | **`-36.81 kB` (`-7.73%`)** | **`< 500 kB` PASS & `<= 480 kB` STRETCH PASS** |
| **Initial total (estimated transfer)** | `123.77 kB` | `119.79 kB` | **`110.04 kB`** | **`-9.75 kB` (`-8.14%`)** | **PASS** |
| Initial JavaScript (`main` + chunks, raw) | `474.46 kB` | `454.39 kB` | **`411.37 kB`** | **`-43.02 kB`** | Unused `@angular/router` pruned (`REC-029`) |
| Initial CSS (`styles.css`, raw) | `21.68 kB` | `21.68 kB` | **`27.89 kB`** | `+6.21 kB` | Centralized tokens + shared primitives |
| Lazy AI chunks (`4` chunks, raw) | `13.88 kB` | `13.88 kB` | **`13.88 kB`** | `0.00 kB` | Zero payload hidden in lazy chunks |
| **Total JS + CSS payload (raw)** | `510.02 kB` | `489.95 kB` | **`453.14 kB`** | **`-36.81 kB`** | Net shrink! |
| **Available headroom under `500 kB`** | `3.86 kB` | `23.93 kB` | **`60.74 kB`** | **`+36.81 kB`** | **`2.54×` Phase 04 headroom** |
| Build warnings / errors (`angular.json` untouched) | `0 / 0` | `0 / 0` | **`0 / 0`** | `0` | **PASS** |

---

## 2. Full Static Asset Payload Accounting

- **In-App Original SVG Artwork (`11` UI/board/avatar/trophy SVGs + `ludo-pattern.svg`):** `~10.2 kB` raw total (`~4.1 kB` gzipped), prefetched once by Angular Service Worker (`ngsw-config.json`).
- **PWA Launcher Icons (`public/icons/`):** Browser/OS fetches only the single applicable icon (`favicon-32x32.png` `2.1 kB` or `ludo-arena.svg` `1.5 kB` in browser tab; `icon-192x192.png` `23.4 kB` / `icon-512x512.png` `99.6 kB` / `apple-touch-icon.png` `13.8 kB` only during PWA installation).
