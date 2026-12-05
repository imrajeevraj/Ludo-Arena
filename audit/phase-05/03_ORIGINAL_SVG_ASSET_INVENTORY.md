# 03 — Original SVG & Raster Asset Inventory (`P05.1` & `P05.11`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 05
- **Machine-Readable Companion Inventory:** `audit/phase-05/svg-asset-inventory.json`

---

## 1. Original Vector Artwork Suite (`13` SVGs — 100% Actively Used)

Every SVG asset was authored from scratch for Ludo Arena with clean geometric paths, zero embedded scripts or raster blobs, and zero copied proprietary commercial assets:

| Asset Path | ViewBox | Size (Bytes) | Active Usage in Application |
|---|---|---:|---|
| `public/assets/branding/ludo-arena-logo.svg` | `0 0 128 128` | `1,548` | Home hero crest & topbar brand pill |
| `public/assets/branding/ludo-arena-wordmark.svg` | `0 0 260 44` | `1,096` | Vector brand lockup |
| `public/assets/avatars/avatar-red.svg` | `0 0 64 64` | `461` | Red player seat & pod avatar (Shield emblem) |
| `public/assets/avatars/avatar-green.svg` | `0 0 64 64` | `468` | Green player seat & pod avatar (Twin Chevron) |
| `public/assets/avatars/avatar-yellow.svg` | `0 0 64 64` | `491` | Yellow player seat & pod avatar (Sunburst Crown) |
| `public/assets/avatars/avatar-blue.svg` | `0 0 64 64` | `454` | Blue player seat & pod avatar (4-Point Compass) |
| `public/assets/avatars/avatar-bot.svg` | `0 0 64 64` | `495` | AI tactician crest |
| `public/assets/game-modes/mode-classic.svg` | `0 0 64 64` | `839` | Setup Classic card & Rules legend |
| `public/assets/game-modes/mode-advantage.svg` | `0 0 64 64` | `786` | Setup Advantage mode card |
| `public/assets/board/safe-shield-star.svg` | `0 0 32 32` | `409` | Rules safe-square legend |
| `public/assets/effects/victory-trophy.svg` | `0 0 120 120` | `1,254` | `WinnerCelebrationComponent` golden chalice |
| `public/assets/pwa/icon-master.svg` | `0 0 512 512` | `1,532` | Master PWA icon & `public/icons/ludo-arena.svg` |
| `public/assets/pwa/icon-maskable.svg` | `0 0 512 512` | `1,636` | W3C 80%-safe-zone maskable icon master |

**Total SVG library footprint:** `~11.5 kB` raw across all 13 vector files (precached offline via `ngsw-config.json`).

---

## 2. Platform-Compatible Raster PWA Exports (`public/icons/`)

Generated deterministically via `audit/scripts/generate-pwa-icons.mjs` (`REC-025`):

- `public/icons/icon-192x192.png` (`192 × 192`, `23,367` bytes, `purpose: "any"`)
- `public/icons/icon-512x512.png` (`512 × 512`, `99,639` bytes, `purpose: "any"`)
- `public/icons/icon-maskable-192x192.png` (`192 × 192`, `14,889` bytes, `purpose: "maskable"`)
- `public/icons/icon-maskable-512x512.png` (`512 × 512`, `64,752` bytes, `purpose: "maskable"`)
- `public/icons/apple-touch-icon.png` (`180 × 180`, `13,794` bytes, iOS/iPadOS Home Screen icon)
- `public/icons/favicon-32x32.png` (`32 × 32`, `2,110` bytes, raster favicon fallback)
