# Token paths and motion

Seven deterministic tests cover counts 2 through 8 and dice 1 through 6. Each checks a track position, a Home entry and exact finish for 126 paths total. The test compares visited display coordinates to the game engine and verifies each sampled rolling position is on the segment from the previous cell to its intended destination. A manual 60 Hz clock samples motion without host contention. Existing tests cover release arcs, multiple captured tokens, reverse returns, effects and canceled motion. The new results establish deterministic geometry. Platform-specific presentation still uses the frame and gameplay receipts.

Each standalone PWA path uses trusted input on the offline installed build. The probe compares token overlay transforms to the canonical path in order and requires a rendered sample near every waypoint. It verifies the final stored position and a single accepted roll. Cue counts are software observations.

| Edition | Paths sampled | Motion samples | One takeoff per hop | One dice impact | Run verdict | Receipt |
| --- | --- | --- | --- | --- | --- | --- |
| personal | 84 | 9853 | 84 | 84 | PASS | [Receipt](evidence/pwa-paths-personal.json) |
| commercial | 84 | 9900 | 84 | 84 | PASS | [Receipt](evidence/pwa-paths-commercial.json) |

[Application test output](evidence/unit-final.txt) / [Existing Android control evidence](../phase-10-ui-refinement/06_TOKEN_MOVEMENT_AUDIT.md)
