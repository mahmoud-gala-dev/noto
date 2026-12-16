# Phase 4 completion report: the context-menu engine

Date: 16 December 2026.

## What exists now

One registry owns every right-click menu. A menu is a list of command ids; the
registry resolves each id against the context and returns what to draw.

- `CommandRegistry` in `packages/core/src/registry.ts`: register, resolve, menu for a
  scope, run. It refuses duplicate ids, keeps disabled items in the menu with the
  reason attached, and resolves submenus against the same context.
- One renderer, `ContextMenuHost`: keyboard navigation (arrow keys, Enter, Escape),
  one level of submenu, viewport flipping so a menu near an edge stays on screen,
  click-outside to close, focus returned to the app, and `title` on disabled items so
  the reason is reachable by hover and by screen readers.
- Scopes wired today: **tab** (close, close others, close to the right, pin, unpin,
  rename, duplicate, move to group with one child per group, remove from group) and
  **tab group** (collapse, expand, pin, unpin, colour with nine children, delete),
  plus **editor** (select all, copy, cut, enabled from the current selection).
- The keyboard map, the menus and the tab list all call the same commands, so there
  is one implementation per action.

## What I ran

| Check | Result |
| --- | --- |
| `tsc --noEmit`, strict | clean |
| `vitest run` | 70 passed, including 5 registry tests (duplicate id refused, disabled items keep their reason, run() refuses a disabled command, keyboard ids exclude disabled items, submenus resolve) |
| Context menus end to end in Chrome | right-click a tab gives nine items; Escape closes it; "Close other tabs" from the menu leaves one tab; right-click the group header gives the group menu with the nine-colour submenu; "Collapse group" from the menu hides every tab; zero console errors |

## A real bug found by the test suite

The document list ordering test was flaky: two documents created in the same
millisecond came back in random order. The cause was that ULIDs were generated with
the plain factory, so the random component decided the order inside a millisecond.
`newId()` now uses the monotonic factory: ids created in the same tick sort in
creation order. The suite ran three times clean afterwards.

## Not done, on purpose

The **selection**, **media** and **workspace** scopes are defined in the type system
but not registered yet: they need features that do not exist until Phase 5 (rich
text selections), Phase 7 (images and attachments) and Phase 8 (the workspace tree).
Registering commands with nothing to act on would be the fake functionality the spec
forbids. Group rename stays on double-click rather than a menu item.

## Next

Phase 5: Tiptap for rich documents, the dual-representation switch with its guards,
and the markdown bridge.
