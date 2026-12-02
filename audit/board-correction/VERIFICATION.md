# Final arena geometry correction

The supplied SVGs define the outlines, arm grids, triangular yards, token slots, colored Home sections, and central dice areas. The supplied JSON defines the shared ring, protected cells, and seat-specific routes. The reference verifier compares the inputs before generating the compact board parameters consumed by the app. [Six-player SVG](../../ludo-6-player-board.svg) · [Eight-player SVG](../../ludo-8-player-board.svg) · [Canonical JSON](../../ludo-board-geometry.json) · [Reference verifier](../../scripts/verify-arena-references.py)

| Board | Rotation | Cells per arm | Shared track | Protected cells | Shared cells on each seat's route | Final route index |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Six players | 60° | 18 | 78 | 12 | 77 | 82 |
| Eight players | 45° | 18 | 104 | 16 | 103 | 108 |

Both boards have three columns and six rows per arm. Each arm’s outer-middle cell is its Home entry, its second-row right cell is the protected start, and its third-row left cell carries the additional safe star. The reference verifier detected no uncovered or overlapping area above its numerical tolerance and verified continuity across every shared-ring transition.

New matches use board version 2. Version 1 checkpoints retain their original routes, safe squares, exact-Home index, and Career records. Replay creates a new match on the corrected board. The square layouts retain their original board definitions and dice positions.

The renderer uses the same uniformly scaled board space for SVG cells, token slots, token and cell touch targets, and forward and reverse movement. The original 3D dice control occupies the center. Permanent rank assets use the corresponding yard’s coordinates.

## Evidence

- All 252 automated tests and all 27 historical browser workflows passed. [Unit test log](evidence/tests/ng-test.txt) · [Historical browser suite](evidence/tests/historical-browser.json)
- The historical runner completed 70,000 matches, checked 52,079 AI differential states, and passed 1,800,000 dice probability checks. [Historical regression](evidence/simulations/phase06-simulations-summary.json)
- The corrected boards each completed 20,000 matches, 55,000 checkpoint round trips, 30,000 AI differential states, and 30,000 path cases. Each 240-match controlled AI tournament put Hard ahead of Medium and Medium ahead of Easy. [Six-player evidence](evidence/simulations/expanded-6.json) · [Eight-player evidence](evidence/simulations/expanded-8.json) · [Six-player AI tournament](evidence/simulations/tournament-6.json) · [Eight-player AI tournament](evidence/simulations/tournament-8.json)
- Both editions passed 66 browser layout cases, verified SVG cell centers and the central dice, and played offline through touch release and legacy restoration. Initial bundles measured 491.68 kB for Personal and 491.25 kB for Commercial. [Personal build](evidence/tests/personal-build.txt) · [Commercial build](evidence/tests/commercial-build.txt)
- [Personal browser checks](evidence/tests/personal-browser.json) · [Commercial browser checks](evidence/tests/commercial-browser.json)
- [Six-player board snapshot](evidence/screenshots/personal-6-portrait.png) · [Eight-player board snapshot](evidence/screenshots/personal-8-portrait.png)
- [Expanded and historical simulation results](evidence/simulations/)
- Both debug APKs passed offline emulator setup, prepared 4-, 6-, and 8-player finishes, portrait and landscape, native save and restore, replay, and exactly-once Career rewards. The six-player runs also exercised the central dice, forward animation, reverse capture recovery, and process-death recovery during each of the first three rank banners. The installed APK hashes matched the inspected packages. [Personal Android run](evidence/android/personal-expanded-runtime.json) · [Commercial Android run](evidence/android/commercial-expanded-runtime.json) · [APK and AAB inspection](evidence/android/artifacts/artifacts.json) · [Recordings](evidence/recordings/)

The native finish workflows used prepared checkpoints. Uninterrupted yard-to-terminal recordings, physical-device and TalkBack testing, and the Phase 07E Android frame-time gate remain open. Public Android distribution remains NO-GO.
