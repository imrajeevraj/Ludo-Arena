# Android artifacts

| Edition | Format | Bytes | SHA-256 |
| --- | --- | ---: | --- |
| personal | debug | 4,377,203 | `80e0b7ec82f9e8a079095b2521f080c7007d3a4e902c7bb00ec041ac2c8b56ea` |
| personal | release-apk | 3,417,901 | `c40ca3d0e86b62dca810ee609e751a7675b5ec5512dacfbf33b9dbfa26dd370a` |
| personal | release-aab | 3,291,381 | `ba3a3cc9f6a7d1a2d5432a3575d8442cac908487e66a89b6a085c500baa341d1` |
| commercial | debug | 4,377,095 | `dd5133b5f7e7c963f9b5fe12aa86571270be63b95bda1424a770a34994c9cd4b` |
| commercial | release-apk | 3,417,789 | `034ee59bf0fcdab25c98172471c308b7f2536b7686d08ebd5e348c01b43e0c8b` |
| commercial | release-aab | 3,291,274 | `b26e85262ecc794e5ae1a5c7040001b12ba0bfb9ffd7fa7dbaa999c6145ad5d9` |

Personal and Commercial retain version 1.0.0-beta.1 and version code 1, min SDK 26 and target SDK 36. APK checks cover archive integrity, SDK metadata, permissions, alignment, debug state and signature expectations. AAB validation uses the official bundletool 1.18.3 checksum-pinned release. [Artifact inventory and local paths](android-artifacts.json) · [Bundletool release](https://github.com/google/bundletool/releases/tag/1.18.3)
