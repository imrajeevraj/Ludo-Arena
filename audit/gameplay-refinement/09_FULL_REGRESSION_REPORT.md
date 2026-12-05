# Full regression

Historical tests remain in the suite. Scenario fixtures that depend on the old route now derive the finishing position or use traditional positions 50, 55 and 56. Legacy route and save fixtures still check positions 51 through 57.

- Checkpoint recovery, session lifecycle and UI restoration add a second active token that cannot move on the prepared die. This preserves the single legal manual choice with two active tokens.
- Keyboard gameplay now checks that the only active token moves automatically on a non-six. It retains explicit keyboard selection on a six.
- Session lifecycle and custom probability tests check shared-odds acceptance before creating unequal-odds games.
- Native recovery observes the automatic last move. Path-animation tests supply explicit reverse waypoints and use the new reaction timing.
- Browser fixtures use a six for manual finishing and assert saved mode configuration across replay. Shared asymmetric setup explicitly records consent. The settings workflow starts a Classic match, and responsive checks require an actual board.

[Unit and coverage](evidence/tests/final-angular.txt) ? [Historical browser workflows](evidence/tests/browser-matrix.json) ? [Simulation summary](evidence/simulations/phase06-simulations-summary.json)
