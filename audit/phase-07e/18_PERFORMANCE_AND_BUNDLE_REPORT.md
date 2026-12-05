# Performance and bundle report

Initial and lazy raw sizes in kB are from the production builds.

| Edition | Phase 07-R initial | Phase 07E initial | Classic renderer | Expanded renderer |
| --- | ---: | ---: | ---: | ---: |
| personal | 497.35 | 485.59 | 33.13 | 12.55 |
| commercial | 496.94 | 485.15 | 33.13 | 12.55 |

The classic renderer is lazy in both production editions. Both boards share the panel and overlay code. PWA prefetch caches the lazy board files. Expanded simulations and native observations provide decision and animation timings. Physical-device frame qualification remains open. [Bundle table](bundle-comparison.json) · [Benchmarks](performance-benchmark.json)
