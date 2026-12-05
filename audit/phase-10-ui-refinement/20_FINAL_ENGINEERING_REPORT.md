# Phase 10 engineering report

## A. UI refinement status

Provisional baseline **46.80%**, final **71.60%**, change **+24.80 percentage points**. Remaining refinement is **28.40%**. Verification coverage is **78.60%**, leaving **21.40%** unverified. New platform evidence contributes to the change alongside product fixes. The 98% target remains unmet.

## B. Platform scores

| Platform | Baseline / 100 | Final / 100 | Final coverage % |
| --- | --- | --- | --- |
| Desktop Web | 74 | 93 | 93 |
| Mobile Web | 74 | 93 | 93 |
| PWA | 53 | 70 | 73 |
| Android Personal | 33 | 52 | 68 |
| Android Commercial | 0 | 50 | 66 |

## C. Animation quality

Faces 1–6 settle to the authoritative result, every tested intermediate hop matches the engine route, single and double captures return to the yard, and exact Home produces its bonus. Classic traveling tokens retain their numbers. The stack selector addresses token 3 independently. Android frame delivery remains outside the target.

## D. Audio quality

Desktop milestone-to-oscillator timing p50 / p95 / p99 was 0.2 / 0.4 / 0.4 ms across 50 voiced landing/impact milestones. Missing and duplicate cues in that sample were 0 and 0. The decoded mix had 0 full-scale samples. The traces cover activation, tumble, impact, hop, capture, reverse, Home and turn feedback. Physical speaker/display latency remains unverified.

## E. Performance

Desktop active frame p50 / p95 / p99 was 16.7 / 16.8 / 16.8 ms. Input to observed rolling DOM was 16.9 / 21.1 / 21.1 ms. Both Android editions exceeded the 20 ms p95 gate. Estimated jank is specific to the emulator and sampled action. Long-session retained-heap stability and high-refresh handset behavior remain open.

| Edition | Run | Seats | Frames | P50 ms | P95 ms | P99 ms | Estimated missed vsyncs % |
| --- | --- | --- | --- | --- | --- | --- | --- |
| personal | before | 6 | 49 | 33.3 | 50 | 66.8 | 41.0 |
| personal | final | 4 | 39 | 33.3 | 66.6 | 66.7 | 54.7 |
| personal | final | 6 | 38 | 33.4 | 50.1 | 50.1 | 54.2 |
| personal | final | 8 | 32 | 49.9 | 66.7 | 66.7 | 62.4 |
| commercial | final | 4 | 22 | 50 | 133.5 | 216.6 | 73.8 |
| commercial | final | 6 | 31 | 33.4 | 83.3 | 116.6 | 63.5 |
| commercial | final | 8 | 28 | 50 | 66.7 | 83.3 | 67.1 |

## F. Defect status

Seven product findings included three high-severity findings and zero critical findings. Six were resolved. Native frame delivery remains open. The lifecycle timeout and short-test failures have separate receipts in the lifecycle report. The scorecard identifies unverified requirements individually.

## G. Final builds

Runtime source commit `eba8e8a940a0e266a745e4f2f02392f9c518d605` includes the inherited gameplay and branding edits. Each debug-signed APK passed signature, application ID and packaged PWA hash verification. Optimized distributions are in `dist/web/personal/browser` and `dist/web/commercial/browser`.

| Edition | Application ID | Bytes | SHA-256 |
| --- | --- | --- | --- |
| personal | com.smvmsoftware.ludoarena | 4528331 | 365f24a621d38d0abb36fcd633500d63b8e933c9fc48aaf1c02c269e718075fc |
| commercial | com.smvmsoftware.ludoarena.commercial | 4527835 | 84b6befedead357e3a63870602b63327e21d5b6b28b3f08932c0745d616766f4 |

## H. Release qualification

Both final APKs completed offline Classic, Hexagonal and Octagonal matches using Reduced Motion. Both editions passed 200 confirmed foreground transitions and retained match and Career data after upgrade.

**Public production NO-GO.** The artifacts support internal QA. Native frame timing, physical handheld accessibility, tactile and speaker verification, Commercial eight-hour offline qualification, production signing and repository release controls remain open.

[Scorecard](18_WEIGHTED_UI_SCORECARD.md) · [Android performance](11_ANDROID_PERFORMANCE_REPORT.md) · [Lifecycle](13_LIFECYCLE_AND_STRESS_TESTS.md) · [Artifact manifest](19_ANDROID_ARTIFACT_MANIFEST.json)
