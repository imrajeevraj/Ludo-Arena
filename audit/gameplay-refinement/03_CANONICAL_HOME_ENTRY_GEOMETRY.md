# Canonical home entry

The traditional coordinates branch at position 50. The token enters its colored lane at 51 and finishes at 56. Legacy uses 51, 52 and 57. The shared ring retains all 52 coordinates. Each color's route contains its own 51-cell track prefix, followed by six home cells.

| Color | Canonical entry | First lane cell |
|---|---|---|
| Red | (7, 0) | (7, 1) |
| Green | (0, 7) | (1, 7) |
| Yellow | (7, 14) | (7, 13) |
| Blue | (14, 7) | (13, 7) |

The renderer projects both endpoints through the active orientation and derives the arrow from their difference. The same lookup supplies move previews, AI coordinates and animation steps. Exact-home and overshoot checks use the active route length.

[Route verification](home-route-verification.json)
