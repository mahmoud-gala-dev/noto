# NOTO

Notes, rich text and code, on Windows and the web, from one codebase. Local first:
your documents live in SQLite on the desktop and in IndexedDB in the browser, and
nothing leaves the machine unless you turn sync on.

- Arabic and English, RTL from the first commit.
- One renderer, two storage engines behind one port, proven by a shared conformance suite.
- No native modules: the desktop store uses Node's built-in SQLite.

## Layout

```
apps/
  web/       React + Vite renderer, also the PWA
  desktop/   Electron shell: window, typed IPC bridge, SQLite in the main process
packages/
  shared-types/  entity types, no runtime code
  core/          ids, ordering keys, typography, backgrounds, contrast, command registry
  storage/       StorePort + SQLite adapter + Dexie adapter + migrations
  ui/            shell components (header, menus, tabs, editor pane, status bar)
  i18n/          English and Arabic catalogues, direction
docs/            phase reports
```

## Run it

```bash
pnpm install
pnpm dev:web            # http://localhost:5173
pnpm build:web          # static build in apps/web/dist
pnpm boot:desktop       # builds the renderer and the Electron main, then opens the window
pnpm typecheck
pnpm test
```

The web build for GitHub Pages uses base `/noto/`; the desktop build uses relative
paths. Both are the same source.

## Status

Phase 1 (foundation) and Phase 2 (shell and tab engine) are complete: both apps
boot, documents save through the real store on each platform and survive a reload,
the interface switches between English and Arabic, and the tab engine handles
reordering, pinning, renaming, duplicating, closing and restoring across a 200-tab
session. See `docs/phase-1/COMPLETION.md` and `docs/phase-2/COMPLETION.md`.
