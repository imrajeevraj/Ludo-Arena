# Weighted UI scorecard

Provisional baseline **46.80%**, final **71.60%**, change **+24.80 percentage points**. Remaining refinement is **28.40%**. Verification coverage is **78.60%**, leaving **21.40%** unverified. New platform evidence contributes to the change alongside product fixes. The 98% target remains unmet.

| Platform | Baseline / 100 | Final / 100 | Final coverage % |
| --- | --- | --- | --- |
| Desktop Web | 74 | 93 | 93 |
| Mobile Web | 74 | 93 | 93 |
| PWA | 53 | 70 | 73 |
| Android Personal | 33 | 52 | 68 |
| Android Commercial | 0 | 50 | 66 |

P = pass, F = fail, U = unverified. Each cell shows baseline → final. Each passing subcriterion earns its full predefined weight. The baseline Commercial Android runtime has no directly comparable instrumented measurements. Unverified weight earns zero.

[Assessment rules](assessment-rules.md) · [Platform evidence](evidence/scorecard.json)

## Token movement

| Subcriterion | Weight | Desktop Web | Mobile Web | PWA | Android Personal | Android Commercial |
| --- | --- | --- | --- | --- | --- | --- |
| paths | 8 | P → P | P → P | U → U | U → U | U → U |
| captures | 5 | P → P | P → P | P → P | P → P | U → P |
| home | 4 | P → P | P → P | P → P | P → P | U → P |
| number | 3 | F → P | F → P | F → P | F → P | U → P |

## Performance

| Subcriterion | Weight | Desktop Web | Mobile Web | PWA | Android Personal | Android Commercial |
| --- | --- | --- | --- | --- | --- | --- |
| p50 | 4 | P → P | P → P | P → P | F → F | U → F |
| p95 | 6 | P → P | P → P | P → P | F → F | U → F |
| p99 | 3 | P → P | P → P | P → P | F → F | U → F |
| input | 3 | P → P | P → P | F → F | F → F | U → F |

## Dice

| Subcriterion | Weight | Desktop Web | Mobile Web | PWA | Android Personal | Android Commercial |
| --- | --- | --- | --- | --- | --- | --- |
| faces | 7 | P → P | P → P | P → P | P → P | U → P |
| pips | 4 | P → P | P → P | P → P | P → P | U → P |
| double | 4 | P → P | P → P | P → P | P → P | U → P |

## Audio

| Subcriterion | Weight | Desktop Web | Mobile Web | PWA | Android Personal | Android Commercial |
| --- | --- | --- | --- | --- | --- | --- |
| schedule | 5 | P → P | P → P | U → U | U → U | U → U |
| peak | 2 | P → P | P → P | U → U | U → P | U → U |
| reduced | 2 | F → P | F → P | F → P | F → P | U → P |
| background | 2 | F → P | F → P | U → U | U → U | U → U |
| speaker | 4 | U → U | U → U | U → U | U → U | U → U |

## Design

| Subcriterion | Weight | Desktop Web | Mobile Web | PWA | Android Personal | Android Commercial |
| --- | --- | --- | --- | --- | --- | --- |
| brand | 3 | U → P | U → P | U → P | U → P | U → P |
| surfaces | 3 | P → P | P → P | U → U | U → P | U → P |
| palettes | 3 | U → P | U → P | U → P | U → U | U → U |
| focusContrast | 3 | U → U | U → U | U → U | U → U | U → U |

## Interaction

| Subcriterion | Weight | Desktop Web | Mobile Web | PWA | Android Personal | Android Commercial |
| --- | --- | --- | --- | --- | --- | --- |
| haptics | 3 | F → P | F → P | F → P | F → P | U → P |
| stack | 3 | P → P | P → P | P → P | P → P | U → P |
| invalid | 2 | P → P | P → P | P → P | P → P | U → P |

## Responsive layout

| Subcriterion | Weight | Desktop Web | Mobile Web | PWA | Android Personal | Android Commercial |
| --- | --- | --- | --- | --- | --- | --- |
| layout | 4 | P → P | P → P | P → P | U → U | U → U |
| visible | 3 | P → P | P → P | P → P | U → U | U → U |

## Effects

| Subcriterion | Weight | Desktop Web | Mobile Web | PWA | Android Personal | Android Commercial |
| --- | --- | --- | --- | --- | --- | --- |
| reverse | 2 | P → P | P → P | P → P | P → P | U → P |
| homeOnce | 2 | P → P | P → P | P → P | P → P | U → P |
| medal | 3 | U → P | U → P | U → P | U → P | U → P |
