# Android gameplay verification

ADB installed the debug APK with SHA-256 47d4bea70b1bb12e11833f00d1a2e2f9461d3e596106edb3ec104ed04b3d5a99. The Android WebView ran the packaged game using the normal controls. The runner observed a persisted die for a computer player at each selected difficulty. Checks include the three player counts, disclosed probability settings, pause/resume, force-stop recovery, Back, rotation and native preferences.

Starting from the pending-roll recovery scenario, the offline match then progressed through ordinary player actions to GAME_OVER. Its counters reached 170 rolls, 139 moves, 1 capture and 17 sixes. The runner selected Replay and installed a version-code-2 debug update in place. The test-only upgrade is separate from the delivered version-code-1 binary.

30 of 30 scripted assertions passed. android-e2e-results.json describes the scope of the recovery, rotation, back and accessibility assertions. Additional targeted tests cover specific interruption points. Hardware and OS coverage is listed in the device matrix.

The separate four-player match ran entirely in airplane mode with three human seats operated by the test harness and one Hard computer opponent. After Save & Exit and force-stop, it recovered the same session (revision 3 before termination, 4 after relaunch). Across 453 ordinary rolls, 359 moves and 10 captures, the completed game persisted the ranking 2, 4, 1, 3. A second force-stop and relaunch restored the winner screen. Replay created a new four-player session. [Four-player device result](evidence/emulator/four-player-offline.json).

Five targeted force-stops used prepared boards to make the waiting, rolling, selecting, hopping and capture states repeatable. The probe detected each state on screen before requesting termination. After relaunch, the board and counters matched the durable checkpoint. A pending die restored to the same value. The interrupted hop and capture each finished with exactly one logical move and one capture. [Device results](evidence/emulator/animation-recovery.json).

Two further emulator runs paused the shipped JavaScript at the computer decision and Save & Exit calls, then terminated the Android process. After restart the bot completed one move from its saved die. The interrupted exit recovered the same selectable move, board and counters. [Targeted process-death results](evidence/emulator/critical-recovery.json).

Two 420 ms swipes from the left display edge used Android gesture navigation on the emulator. The first opened the Save & Exit confirmation. The second dismissed it and returned to the board. Predictive transition frames and physical touch ergonomics remain unmeasured. [Device gesture result](evidence/emulator/edge-back.json).
