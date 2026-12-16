# Phase 1 completion report: monorepo and foundation

Date: 16 December 2026. Scope: the foundation only. No tab groups, no workspaces,
no rich text editor, no sync: those are Phases 3, 8, 5 and 10.

## What exists now

A pnpm monorepo with two apps and five packages, strict TypeScript throughout, and
one storage interface with two real implementations.

- `apps/web`: React 19 + Vite 8 renderer, built as a static site (base `/noto/`) and
  as a desktop bundle (relative base).
- `apps/desktop`: Electron 45 shell. Frameless window, `contextIsolation: true`,
  `nodeIntegration: false`, `sandbox: true`, a single allowlisted IPC channel with
  Zod validation per method and a sender-frame check.
- `packages/storage`: `StorePort`, a SQLite adapter (`node:sqlite`, no native module),
  a Dexie adapter, numbered migrations, and a conformance suite that runs the same
  tests against both.
- `packages/core`: ULID ids, fractional ordering keys, typography resolution,
  background presets, WCAG contrast maths, the typed command registry.
- `packages/i18n`: English and Arabic catalogues, direction resolution.
- `packages/ui`: the shell (header, menu bar, tab strip, editor pane, status bar),
  RTL-correct through logical CSS properties.

The app on boot: creates a workspace and a session if they do not exist, restores
open tabs, opens the first one, seeds a bilingual welcome document on first run,
saves on a 600 ms debounce through the store, and restores the theme and language
from preferences.

## What I ran, and what it printed

| Check | Command | Result |
| --- | --- | --- |
| Types | `tsc --noEmit -p tsconfig.json` (TypeScript 7.0.2, strict) | clean, no errors |
| Unit tests | `vitest run` | 45 passed, 3 files (core: ids, ordering, typography, contrast, backgrounds) |
| Conformance, SQLite | `packages/storage/test/sqlite.test.ts` | 15 passed |
| Conformance, Dexie | `packages/storage/test/dexie.test.ts` (fake-indexeddb) | 15 passed |
| Web build | `pnpm --filter @noto/web build` | 129 modules, 432 kB js (133 kB gzip) |
| Desktop build | `vite build --mode desktop` + `esbuild` main/preload | 777 kB main bundle, 484 B preload |
| Web app in Chrome | headless Chrome against the built site, scripted | 1 tab on boot, welcome text 268 chars at rev 2, typed 6 words → rev 3, status "Saved", reload restored the exact text from IndexedDB, View > العربية flipped `dir=rtl` and `lang=ar`, zero console errors |
| Desktop app | `xvfb-run electron .` with a capture hook | window opened, rendered, wrote `noto-desktop.png`; status bar shows `Storage: sqlite`, so the renderer is reading and writing through the IPC bridge into SQLite |

Screenshots: `noto-web.png`, `noto-web-rtl.png`, `noto-desktop.png`.

## Defects found by looking, and fixed

1. Document list order was ambiguous when two documents shared a millisecond
   timestamp. The SQLite test caught it as a flaky assertion; both adapters now
   order by `updated_at DESC, id DESC`, which is deterministic and puts the newer
   ULID first on a tie.
2. In the Arabic interface the status bar printed `dexie :التخزين`, with the Latin
   engine name jumping to the wrong side. The value is now wrapped in `<bdi>`.

## Deliberate deviations from the Phase 0 plan, and why

- **No Tailwind or shadcn/ui yet.** The Phase 1 shell is six components and the
  styling is plain CSS with custom properties, which is what makes the light/dark
  switch and RTL work without a build-time dependency. Tailwind arrives with
  Phase 2, when the component count justifies it; nothing in the current CSS blocks
  that move.
- **`node:sqlite` instead of `better-sqlite3`.** No native module to rebuild against
  Electron's ABI, so the desktop store works in the main process and in Node tests
  with the same code. The adapter is behind the port, so swapping in
  `better-sqlite3` later is one file.
- **Vite pinned to 8.4.2, not 8.4.4.** pnpm 12 enforces a 24-hour minimum release
  age and refused 8.4.4, published the day before. I kept the policy rather than
  disabling it.
- **TypeScript 7 removed `baseUrl`**; path aliases are relative now. Noted because
  it will bite anyone adding a package.

## Not done in this phase, on purpose

Tabs beyond one per document are Phase 2 (create/close/reorder/pin/overflow). Groups
are Phase 3. The context-menu engine is Phase 4. Tiptap and CodeMirror are Phase 5.
Settings panels are Phase 6. No workspace UI, no folders, no search, no attachments,
no sync. The store already has the tables for all of it; the UI does not pretend to.

## What Phase 2 will do

The tab engine on top of this: unlimited tabs, drag to reorder, duplicate, pin,
rename, close others/to the right, restore closed, dirty indicators, overflow,
keyboard map, and session restore measured against the budgets in the Phase 0 report.
