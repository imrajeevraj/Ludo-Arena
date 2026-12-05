# Expanded AI verification

The existing strategic pipeline resolves all board distances, threat checks, safe cells, captures and simulation from board metadata. Easy, Medium and bounded Hard use the same immutable snapshot, move guard and seeded search. Expert remains experimental.

- **6 players.** 240 fair mixed games. easy 0.2% wins and mean rank 5.30, medium 17.7% wins and mean rank 2.84, hard 32.1% wins and mean rank 2.36.
- **8 players.** 240 fair mixed games. easy 0.2% wins and mean rank 7.02, medium 12.8% wins and mean rank 3.54, hard 24.5% wins and mean rank 2.94.

The rank average and win rates report different outcomes for some samples. Desktop Node decision times exclude WebView rendering and transport. The historical Expert comparison reproduced 47.59% against its 53% target. Expert remains unshipped. [AI parity, strength and timing](ai-verification.json)
