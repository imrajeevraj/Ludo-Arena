# Android lifecycle and process recovery

The native app-state listener, visibility handlers and session epochs control turn scheduling, animation cancellation and background audio. Restore uses validated stable snapshots and re-evaluates an outstanding authoritative roll. The queue can flush on backgrounding. Ordinary recovery uses checkpoints already persisted during play.

The emulator exercises Home/foreground, screen lock, unlock and forced relaunch. Vitest covers cancellation under a delayed checkpoint write. Consult lifecycle-verification.json for the scope of each observation. The interval between issuing a termination request and kernel delivery is unmeasured. Counts from deterministic engine simulations do not establish device-wide lifecycle invariants.

Five targeted force-stops used prepared boards to make the waiting, rolling, selecting, hopping and capture states repeatable. The probe detected each state on screen before requesting termination. After relaunch, the board and counters matched the durable checkpoint. A pending die restored to the same value. The interrupted hop and capture each finished with exactly one logical move and one capture. [Device results](evidence/emulator/animation-recovery.json).

Two further emulator runs paused the shipped JavaScript at the computer decision and Save & Exit calls, then terminated the Android process. After restart the bot completed one move from its saved die. The interrupted exit recovered the same selectable move, board and counters. [Targeted process-death results](evidence/emulator/critical-recovery.json).
