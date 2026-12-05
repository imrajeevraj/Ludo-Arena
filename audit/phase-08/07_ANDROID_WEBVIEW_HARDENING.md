# Android WebView hardening

The native host disables file and content access, mixed content, geolocation, form saving, popup creation and multiple windows. Debug WebView inspection follows the build variant. Navigation inside the host is restricted to the local HTTPS origin. [Native evidence](android-artifacts.json) · [Android WebView guidance](https://developer.android.com/privacy-and-security/risks/webview-unsafe-file-inclusion)
