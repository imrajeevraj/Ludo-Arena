# Application threat model

| Threat | Asset | Trust boundary | Likelihood | Impact | Control |
| --- | --- | --- | --- | --- | --- |
| Tampering | Saved match and pending rolls | Web storage and Android checkpoint files | Medium | High | Versioned schema, bounded parsing and durable validation |
| Tampering | Career XP and receipts | Concurrent tabs, retries and stale callbacks | Medium | Medium | Transactional ledger, receipts and reset markers |
| Information disclosure | Names, profiles and match data | Native bridge, browser origins and backup | Low | High | Scoped keys, edition isolation, backup exclusions and same-origin policy |
| Spoofing | Packaged application origin | WebView navigation and worker scopes | Low | High | Local HTTPS origin, no remote server URL and enforced CSP |
| Elevation of privilege | Browser script and bridge calls | Angular template and module boundaries | Low | High | Text interpolation, Trusted Types and packaged WebView controls |
| Denial of service | Turn continuity and storage availability | Untrusted save data and lifecycle transitions | Medium | Medium | Size caps, explicit volatile mode and recovery checks |
| Repudiation | Local match history | Device owner or rooted device | High | Low | Local statistics with no remote competitive trust claim |
| Tampering | Build assets and future signing credentials | Dependency registry and build runners | Low | High | Lockfile, provenance and unsigned qualification artifacts |

Player input crosses presentation validation, typed application services and engine authority before persistence. The packaged WebView crosses an additional Capacitor boundary. Device-owner and rooted-device tampering remain limitations of local competitive records. [Structured inventory](threat-model.json)
