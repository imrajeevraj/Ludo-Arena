# Ludo Arena

Ludo Arena is a responsive Angular 21 Ludo game with an original board-game visual identity, offline/local play, computer opponents, fair and asymmetric dice modes, and installable PWA support.

## Run locally

```bash
npm install
npm start
```

Open `http://localhost:4200`.

## Build and tests

```bash
npm run build
npm test -- --watch=false
```

The test suite checks the 52-square loop, quadrant start and home paths, release and exact finishing, captures, protected squares, turn switching, the three-sixes rule, rankings, bot move legality, and dice distributions. The fair and strong advantage modes are each simulated for 100,000 rolls per color.

## Game modes

- **Classic:** each face is equally likely for every color.
- **Blue & Green Advantage:** Blue/Green use 13% for faces 1–5 and 35% for 6. Red/Yellow use 18.4% for faces 1–5 and 8% for 6.
- **Mild** and **Custom** advantage settings are available. Custom settings keep every face possible and distribute the remaining probability equally across 1–5.
- The asymmetric mode and probability settings are disclosed in setup and during play.

## Gameplay

- 2–4 human or computer players; select computer difficulty in Game Settings.
- Roll a 6 to release a token. Select a highlighted token to move.
- Eligible opponent tokens are captured and sent to their yard; star squares are protected.
- A 6 or capture earns an extra turn. Three consecutive sixes end the turn by default; this can be changed in settings.
- Exact movement is needed to finish on the home path. Finished players receive match rankings.
- Player names, colors, and human/computer control are configurable in setup. Captured count, home count, current die, and active turn are shown around each player's corresponding board quadrant.

## Persistence and PWA

The versioned game state is stored in LocalStorage and validated when restored. Production builds enable Angular's service worker and cache the game shell for offline use. The custom SVG app icon is in `public/icons/ludo-arena.svg`.

## Structure

- `src/app/core/models`: gameplay types and dice configuration
- `src/app/core/engine`: pure TypeScript movement, captures, turns, and rankings
- `src/app/core/services`: injectable game engine, validated persistence, dice probabilities, bot decisions, and sound effects
- `src/app/features/game`: board, player-panel, and dice components
- `src/app/app.ts`: setup, turn lifecycle, settings, and save/restore
- `public/manifest.webmanifest`, `ngsw-config.json`: install and offline configuration

## Android beta

The Android edition packages the same Angular game and works offline from its first launch. Android uses private checkpoint files. Browser and PWA saves stay in the browser that created them.

Use Node 20.20, JDK 21, Android SDK platform 36 and build tools 36.1.0. Set JAVA_HOME and ANDROID_HOME to the installed tool directories. From the repository root run the following commands.

```shell
npm ci
npm run android:build:debug
```

The debug APK is exported to dist/android-artifacts. With an Android test device selected, npm run android:run builds, syncs and launches the app. The commands npm run android:build:release and npm run android:bundle produce the release APK and AAB. These are unsigned unless all four LUDO_UPLOAD signing variables reference authorized credentials. See the [Phase 06 report](audit/phase-06/27_PHASE_06_FINAL_REPORT.md) for exact artifacts, checksums and qualification results.
