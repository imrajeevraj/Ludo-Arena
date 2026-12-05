# Memory and background execution

The running game measured 115.47 MiB total process PSS. After sending the app Home, the application process consumed 1 CPU ticks at 100 ticks/second in a 8.11-second sample. This short sample covers the application process. A long background trace across WebView renderer processes and repeated memory measurements are still needed for leak qualification.

The captured application logs contained 0 crash signatures and 0 ANR signatures. There was a separate emulator transport loss during the earlier hardware-renderer run. Emulator battery percentages cannot establish handset battery drain or thermal throttling. See evidence/performance and evidence/logcat.
