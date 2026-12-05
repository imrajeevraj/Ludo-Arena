# Build automation

The Android workflow uses read-only repository access, Node 20, JDK 21, API 36, locked npm installation, TypeScript checks, Angular tests, fresh Capacitor assets, native tests and lint. It validates SHA-256 checksums and uploads internal artifacts. Pull-request jobs use unsigned release outputs.

Local Gradle completed debug and release lint. Debug findings were {'Fatal': 0, 'Error': 0, 'Warning': 15, 'Information': 0}. Release findings were {'Fatal': 0, 'Error': 0, 'Warning': 15, 'Information': 0}. JVM test results are separate from JavaScript coverage. The CI definition has not been verified on a remote runner. REC-031 remains open.
