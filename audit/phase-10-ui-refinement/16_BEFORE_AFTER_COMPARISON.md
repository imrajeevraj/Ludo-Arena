# Before and after comparison

The fixtures cover all six dice faces and step counts, yard release, automatic and manual selection, corner routes, single and double capture, reverse travel, Home lane, exact Home, bonus, invalid six, exit, standings and 5/7/8-player boards. The actions appear in timeline order. Playwright records silent video and a separate MediaRecorder captures the actual Web Audio mix. Each decoded pair of frames was compared. Motionless frames include intentional holds. The two files have different capture clocks.

| Run | Video | Audio | Decoded frames | Changing pairs | Unchanged pairs |
| --- | --- | --- | --- | --- | --- |
| desktop-before | [Screen recording](evidence/desktop-before/page@1942cd46d9bdbead60b3bd97393af129.webm) | [Software mix](evidence/desktop-before/game-mix.webm) | 941 | 930 | 10 |
| desktop-final | [Screen recording](evidence/desktop-final/page@6646f336f7c4bdc93bc443d00dfe9550.webm) | [Software mix](evidence/desktop-final/game-mix.webm) | 936 | 933 | 2 |
| mobile-touch-before | [Screen recording](evidence/mobile-touch-before/page@9a88a3c9e61fc8f687a6cacc3cfd0441.webm) | [Software mix](evidence/mobile-touch-before/game-mix.webm) | 923 | 902 | 20 |
| mobile-touch-final | [Screen recording](evidence/mobile-touch-final/page@5e16545d4c9b61957bfc70af647cb3d1.webm) | [Software mix](evidence/mobile-touch-final/game-mix.webm) | 895 | 892 | 2 |

[Before player cards](evidence/layout-before/five-at-800.png) · [After player cards](evidence/layout-personal/five-at-800.png) · [Before multiple capture](evidence/desktop-before/multiple-capture.png) · [After multiple capture](evidence/desktop-final/multiple-capture.png) · [Winner](evidence/desktop-final/winner.png)
