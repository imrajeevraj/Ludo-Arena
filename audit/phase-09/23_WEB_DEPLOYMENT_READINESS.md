# Web and PWA deployment readiness

| Edition | Initial bundle | Archive |
| --- | ---: | --- |
| personal | 493.23 kB | `dist/phase09-web/LudoArena-1.0.0-beta.1-personal-web-pwa.zip` |
| commercial | 492.80 kB | `dist/phase09-web/LudoArena-1.0.0-beta.1-commercial-web-pwa.zip` |

The Web and PWA targets are NO-GO pending elapsed stability, remote release checks and production hosting qualification. Stage each edition at its own HTTPS origin when authorized. Apply the repository header rules. Keep the entry document and worker manifests revalidatable, and immutable hashed chunks available for existing clients during rollout and rollback. Repeat the update and offline checks through the production CDN. [Web artifact inventory](web-artifacts.json) · [PWA evidence](pwa-verification.json)
