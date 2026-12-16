# Phase 11 - security, accessibility, performance, testing

Everything below was measured against the deployed site
(https://mahmoud-gala-dev.github.io/noto/), not against a plan.

## Security

**Content Security Policy.** `apps/web/index.html` now ships a policy that allows
scripts only from the app itself (`script-src 'self'`), images from the app, `blob:` and
`data:`, media from the app and `blob:`, frames only from
`https://www.youtube-nocookie.com`, connections from the app and
`https://*.supabase.co` (for Phase 10), and blocks `object-src`, `base-uri` and
`form-action` outright. The desktop build loads the same bundle, so it gets the same
policy.

**Paste sanitizer.** `packages/editor/src/sanitize.ts` runs on every paste before
ProseMirror parses the HTML. It drops `script`, `style`, `iframe`, `object`, `embed`,
`svg`, `form`, `input`, `link`, `meta`, `base` and friends with their children, strips
every `on*` attribute, every inline `style`/`srcset`, and any `href`/`src` that is not
http, https or mailto.

Live proof (`paste-check.mjs`): a paste carrying `<script>`, `<img onerror>`,
`<a href="javascript:...">`, an `<iframe>`, a `<style>` block and an inline `style`
attribute produced **0** script nodes, **0** iframes, **0** style nodes, **0** `on*`
attributes, **0** unsafe hrefs, and `window.__pwned` stayed undefined, while the bold
text and the https link survived. Zero CSP violations and zero console errors during the
same run.

**Electron.** `contextIsolation` on, `nodeIntegration` off (also in workers and
sub-frames), `sandbox` on, `webviewTag` off, `allowRunningInsecureContent` off,
`experimentalFeatures` off. Every permission request and permission check is refused
(`setPermissionRequestHandler` / `setPermissionCheckHandler` return false). Every
web-contents gets a window-open handler that opens http(s) links in the system browser
and denies everything else, plus a `will-navigate` guard that blocks any URL outside the
app, and `will-attach-webview` is prevented. IPC was already sender-checked and
method-allowlisted with a zod schema per method.

## Accessibility

axe-core 4.x, WCAG 2.0/2.1 A and AA rules, run over five live states (code editor,
rich text, appearance panel, files and media panel, file menu open).

| | violations |
| --- | --- |
| before | 16 findings across 4 rules (2 critical, 2 serious) |
| after | **0** |

What was wrong and what changed:

- **`aria-checked` on `role="menuitem"`** (critical, 6 nodes): a checkable menu item now
  uses `role="menuitemradio"`; plain items keep `role="menuitem"`.
- **Tab strip children** (critical): the strip declared `role="tablist"` but contained
  group headers, close buttons and pins, which is not a valid tablist. A strip with
  groups and per-tab close buttons is not the ARIA tabs pattern, so the strip is now a
  set of `role="group"` buckets of plain buttons, the active tab carries
  `aria-current="page"`, and the tab role is gone. Screen readers get real button names
  instead of an invalid widget.
- **Nested interactive controls** (serious): the tab used to be a focusable container
  holding a focusable close button. The tab is now a button, the close button is its
  sibling, and `Delete` on a focused tab closes it (verified live: 3 tabs, Delete, 2
  tabs).
- **Group name contrast** (serious, 4.37:1 against 4.5:1): group names are painted in the
  group's accent, which is chosen for a stripe, not for 12px type. `ensureContrast` in
  `packages/core/src/contrast.ts` now walks the accent toward black or white until it
  clears 4.5:1 against the strip behind it. Live: `#2563eb` renders as `#235edf`.

## Performance

Measured on the deployed site, headless Chrome, 1280x900 (`perf2.mjs`):

| measure | value |
| --- | --- |
| first contentful paint | 520 ms |
| DOMContentLoaded | 462 ms |
| `.cm-content` ready | 1331 ms |
| typing, per inserted character | 0.15 ms average, 0.7 ms worst |
| input to next frame | 16.4 ms average (one frame) |
| JS heap after load | 6.7 MB |
| DOM nodes | 228 |
| build output | 1.6 MB total, 1.2 MB one JS chunk, 26 KB CSS |

Named cost: the JS is one 1.2 MB chunk, so the first paint waits on all of it. Lazy
loading the rich-text editor (Tiptap) and the appearance panel is the next real win and
was not done in this phase.

## Testing

- 130 tests across the workspace, all passing (`pnpm test`).
- Coverage (`pnpm test:coverage`): 88.53% statements, 68.88% branches, 90.16% functions,
  92.79% lines.
- New this phase: `ensureContrast` tests (4) and the attachment budget tests (3).
- Named gaps: `packages/core/src/commands.ts` is at 0% coverage (it is the keyboard
  command table, exercised only through the browser harnesses); the paste sanitizer is
  proven by the live harness rather than a unit test because it needs a real DOM.
