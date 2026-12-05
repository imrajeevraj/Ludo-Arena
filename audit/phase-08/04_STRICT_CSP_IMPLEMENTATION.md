# Strict CSP implementation

Both production builds disable critical CSS inlining. Local hosted response verification is **PASS**. The policy restricts scripts, workers and connections to the app origin. The CSS element policy allows Angular’s component style elements. Styles set through HTML attributes remain disallowed.

The packaged and offline document carries a meta policy. The hosted header additionally enforces framing restrictions. Capacitor injects its trusted runtime before the HTML meta policy. The separate development policy permits local HMR connections and development style/script handling. [CSP results](csp-verification.json) · [Angular security guide](https://angular.dev/best-practices/security)
