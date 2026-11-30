# Offline launch and local assets

Airplane mode was enabled before a clean installation of the debug APK. Its first Home screen exposed an enabled play action at https://localhost. Captured resource origins were https://localhost. The observation includes debugger attachment latency. See evidence/emulator/offline-cold-and-warm.json.

The separate offline workflow ran Easy, Medium and Hard opponents, persisted and continued a match, reached a winner and replayed. The Android run found zero registered service workers on launch. Browser regression verified the PWA service worker and offline reload. The release manifest omits INTERNET and the Android build packages the production files.

The separate four-player match ran entirely in airplane mode with three human seats operated by the test harness and one Hard computer opponent. After Save & Exit and force-stop, it recovered the same session (revision 3 before termination, 4 after relaunch). Across 453 ordinary rolls, 359 moves and 10 captures, the completed game persisted the ranking 2, 4, 1, 3. A second force-stop and relaunch restored the winner screen. Replay created a new four-player session. [Four-player device result](evidence/emulator/four-player-offline.json).
