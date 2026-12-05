# Android layout qualification

The installed Android apps run at the AVD's original display settings in the first table. The emulator changes Android user rotation before measuring each seven-count table. The assertions report the actual WebView viewport and the regions occupied by the board and enabled die.

| Platform | Orientation | Counts tested | Board and die inside viewport | Receipt |
| --- | --- | --- | --- | --- |
| Android Personal | portrait | 7 | 7 | native-portrait/personal.json |
| Android Personal | landscape | 7 | 7 | native-landscape/personal.json |
| Android Commercial | portrait | 7 | 7 | native-portrait/commercial.json |
| Android Commercial | landscape | 7 | 7 | native-landscape/commercial.json |

The resolution matrix changes twelve phone and tablet sizes through Android `wm size` at 160 dpi and measures the actual WebView. A pass includes horizontal overflow, board and die bounds and the die's hit target. The first sweep also attempted three desktop-sized modes. Android's window service stopped responding before the results could be saved. The next sweep retained each player count's results and ended when the Commercial measurements stopped advancing. The final retry applied the display size before locking orientation, then reused the activity for player counts at the same size. It preserved completed observations from the exact APKs. Hardware cutouts, display density variation and TalkBack have separate verification gaps. [Initial emulator failure](evidence/native-viewport-initial-failure.txt)

The separate visibility check requires the board and die to fit at 320 × 568 and 568 × 320 for every player count. All other measured narrow widths also contribute to this check. The full layout criterion requires all twelve sizes per count.

| Edition | Attempted | Measured | Run verdict | Receipt |
| --- | --- | --- | --- | --- |
| personal | 84 | 78 | FAIL | [Receipt](evidence/native-viewports-first-pass/personal.json) |
| commercial | 36 | 16 | INCOMPLETE | [Receipt](evidence/native-viewports-first-pass/commercial.json) |

| Platform | Requested | Observed | Board and die inside | All checks passed | Run verdict | Receipt |
| --- | --- | --- | --- | --- | --- | --- |
| Android Personal | 84 | 84 | 84 | 84 | PASS | [Receipt](evidence/native-viewports/personal.json) |
| Android Commercial | 84 | 84 | 84 | 84 | PASS | [Receipt](evidence/native-viewports/commercial.json) |

The complete viewport sweep also ran on both optimized Web builds as a separate browser comparison.

| Edition | Browser combinations | Board and die inside without overflow | Receipt |
| --- | --- | --- | --- |
| personal | 105 | 105 | [Receipt](evidence/browser-layout/personal/matrix.json) |
| commercial | 105 | 105 | [Receipt](evidence/browser-layout/commercial/matrix.json) |

[Verification gaps](16_VERIFICATION_GAP_REGISTER.md)
