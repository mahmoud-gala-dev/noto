# Phase 2 completion report: shell and tab engine

Date: 16 December 2026.

## What exists now

**The tab engine.** Unlimited tabs, each backed by its own document row. Create,
close, reorder by dragging, pin and unpin (pinned tabs always come first), rename
in place by double-click or F2, duplicate, close others, close to the right, reopen
closed, dirty indicators, per-tab cursor and scroll position, and session restore
that brings all of it back after a reload or a restart.

**The editor.** CodeMirror 6 replaced the Phase 1 textarea: line numbers, history,
search, folding, bracket matching, active line, a theme driven by the app's CSS
variables, and a content direction that follows the interface language, so an
Arabic session edits right-to-left.

**The layout that survives 200 tabs.** The strip scrolls horizontally while the
new-tab and tab-list buttons stay pinned; the active tab scrolls into view without
scrolling the document; a tab list panel lists every tab with per-tab actions, so
nothing depends on a tab being visible.

## What I ran

| Check | Result |
| --- | --- |
| `tsc --noEmit`, TypeScript 7.0.2 strict | clean |
| `vitest run` | 56 passed: 15 core, 11 tab-engine unit tests, 15 SQLite conformance, 15 Dexie conformance |
| Tab engine end to end in Chrome | 4 tabs created with Ctrl+T, a real pointer drag moved the third tab to the front (tab ids confirm the new order), pin set through the tab list, reload restored order, pin and every tab's own text (TAB2, welcome, TAB1, TAB3), close-others left 1 tab, reopen brought back 2, zero console errors |
| 200 tabs | created in 9.9 s at 45 ms per tab; reload to all 200 tabs on screen 240 ms (budget 1500 ms); switch to tab 100: highlight in 41 ms, editor remounted in 16 ms (budget 80 ms); 671 DOM nodes, 13 MB JS heap |
| Desktop build | renderer + Electron main rebuilt, window opens, still reads and writes SQLite through IPC |

## Defects found by looking, and fixed

1. **Text could be lost when opening a new tab.** Creating a tab did not flush the
   outgoing document first, so text typed in the previous second was dropped when
   the debounce fired against the new document. Fixed: every tab switch now flushes
   and records the cursor before leaving. The end-to-end test now asserts each
   tab's own text after a reload, which is what caught it.
2. **A save that finished after a switch could adopt the old document.** `persist`
   now only adopts the saved record if it is still the active document.
3. **The whole page scrolled, hiding the header**, when the active tab was scrolled
   into view with 200 tabs. The strip now scrolls itself, and the app grid uses
   `minmax(0, 1fr)` so a wide strip cannot widen the layout.
4. **The new-tab and tab-list buttons were pushed off-screen** at 200 tabs because
   the strip's flex item had `min-width: auto`. They now live outside the scrolling
   area.
5. **Status bar said "1 lines"**. Singular handled for English.

## Not done, on purpose

Groups (Phase 3), the shared context-menu registry (Phase 4), Tiptap and editor
switching (Phase 5), typography and background panels (Phase 6). Tab context menus
are deliberately not hand-rolled: they arrive with the registry in Phase 4, and the
tab list panel covers every one of those actions until then.

## Next

Phase 3: coloured tab groups with icons, drag tabs into groups, group sessions,
and the delete semantics that keep documents safe.
