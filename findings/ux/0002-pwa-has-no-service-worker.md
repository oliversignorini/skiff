---
type: ux
severity: minor
status: wontfix
slice: baseline
source: reviewer
evidence: [app/manifest.ts, e2e/pwa.spec.ts]
---

# The PWA baseline has no service worker

The brief asks for installability with no offline caching, so the template ships
a `manifest.webmanifest`, icons, `theme-color` and a standalone display mode,
and no service worker. Current Chromium does not require a service worker for
the install prompt; Safari "Add to Home Screen" never did. `e2e/pwa.spec.ts`
checks the manifest and every icon it references, but it cannot prove the
browser's install prompt appears (that needs a real device over HTTPS).

Marked `wontfix` for the template. An app that needs offline behaviour should
add a service worker deliberately, with its own cache-invalidation story.
