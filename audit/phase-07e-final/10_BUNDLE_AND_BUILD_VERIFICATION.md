# Bundle and build verification

| Edition | Initial raw bundle | Shared target | Offline manifest |
| --- | ---: | ---: | --- |
| personal | 491.69 kB | <500 kB | Present |
| commercial | 491.26 kB | <500 kB | Present |

Both editions pass the mandatory limit. Both exceed the preferred 480 kB target. Fresh native debug packages use the existing debug signature. APK release and AAB release outputs are unsigned. The inspection checks the two native IDs, artifact hashes and embedded JS/CSS against the corresponding Web editions. [Build and lazy size data](bundle-comparison.json) · [Android artifact inventory](android-artifacts.json)
