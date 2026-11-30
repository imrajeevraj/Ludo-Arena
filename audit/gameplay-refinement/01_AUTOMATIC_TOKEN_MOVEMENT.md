# Automatic token movement

For a new traditional match, GameEngine counts human tokens outside the yard and short of final Home. A legal roll from one through five auto-selects only when exactly one such token exists. Two active tokens preserve manual selection even if just one is legal. A human six always uses the manual selection controls. Computers use the existing AI pipeline.

The app checkpoints the authoritative result before dice animation. After the die settles, automatic selection enters the same epoch-checked move method as a manual click. It suppresses manual highlights and reserves the coordinator before returning control. Checkpoint restoration can submit the same eligible move from the stored die. Match exit, restart, replay and tab conflict checks protect against stale actions.

[Gameplay results](gameplay-verification.json)
