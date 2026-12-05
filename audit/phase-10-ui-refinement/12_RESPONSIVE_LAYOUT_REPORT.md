# Responsive layouts

The matrix includes every requested viewport, two additional mobile landscapes and an 800-pixel-square tablet. Each viewport runs with 2–8 players. The runner waits for the lazy board and enabled die before measuring. Full initial visibility requires the board and die to fit both axes. A scrolling layout may pass horizontal overflow but fail initial visibility.

| Test | Layouts | Clipped default names | Horizontal overflows |
| --- | --- | --- | --- |
| layout-before | 105 | 103 | 0 |
| layout-personal | 105 | 0 | 0 |
| layout-commercial | 105 | 0 | 0 |
| pwa-before | 105 | 109 | 0 |
| pwa-final | 105 | 0 | 0 |

[Personal](evidence/layout-personal/matrix.json) · [Commercial](evidence/layout-commercial/matrix.json) · [Offline PWA](evidence/pwa-final/matrix.json)
