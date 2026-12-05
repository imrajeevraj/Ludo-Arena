# Edition isolation verification

| Boundary | Personal | Commercial |
| --- | --- | --- |
| Android application ID | `com.smvmsoftware.ludoarena` | `com.smvmsoftware.ludoarena.commercial` |
| Native career key | `ludo-arena-career-personal` | `ludo-arena-career-commercial` |
| IndexedDB database | `ludo-arena-career-personal` | `ludo-arena-career-commercial` |
| Probability policy | Classic and disclosed Advantage, including unequal-odds consent for local multiplayer | Equal authoritative odds, Classic-only production path |

The ledger verifies the edition and mode both on decode and on insertion. A tagged foreign-edition checkpoint or a legacy asymmetric checkpoint presented to Commercial surfaces the existing incompatible-save action before it can feed the career ledger.

Use separate origins for Personal and Commercial web or PWA deployments. Shared-origin deployments retain separate career databases, but the pre-existing checkpoint and preference keys and root service worker scope share that origin. Publishing both builds under that scope creates service worker and current-save conflicts. The tagged checkpoint is guarded, and explicit replacement can overwrite the shared current-save slot.

Android stores Career in private app files with the existing durable checkpoint bridge. The Android backup configuration excludes both career payload and temporary filenames. Deleting a profile anonymizes the associated history seats and erases their rewards. Reset clears recorded statistics and history while keeping profile identities and receipt IDs. The saved board has its own lifecycle and can contain the display names originally used for that match. Removing a board save uses the existing discard controls.

[Edition verification evidence](edition-statistics-verification.json) · [Personal profile view](evidence/browser/personal-profile.png) · [Commercial profile view](evidence/browser/commercial-profile.png)
