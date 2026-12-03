# Memory and resource stability report

The explicit-GC Node workload exercised 1,000 dice, 2,000 moves, 500 captures, 500 Home celebrations, 250 restarts, 200 cancellations and 100 resizes. It reported a 233.94 KiB heap delta and zero retained animation resources after cleanup.
The separate offline browser cycle receipts include sampled listener, DOM node and JS heap counts. Completed cycles are personal 250, commercial 250. The native profile contains one emulator memory snapshot. Longitudinal native PSS and graphics memory on physical Android remain unverified.

[memory-stability-results](memory-stability-results.json) [memory-benchmark](evidence/memory/memory-benchmark.json) [soak-test-results](soak-test-results.json)
