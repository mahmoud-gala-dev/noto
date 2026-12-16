# Phase 3 completion report: coloured tab groups

Date: 16 December 2026.

## What exists now

Groups are persisted rows, not a visual grouping over an array.

- **Create, rename, recolour, icon, collapse, pin, delete.** "New group" creates the
  next palette colour and moves the active tab into it; renaming happens in the
  header itself (double-click); colours come from the nine-colour palette and resolve
  per theme, so a group stays legible in dark mode; icons are chosen from a fixed list
  of names, never markup.
- **Drag in and out.** Dragging a tab onto a group header moves it into that group;
  dragging back into the strip body reorders it. One write per move, because the
  position is a fractional key.
- **Collapse and pin.** Collapsing hides a group's tabs and leaves its header with a
  count; pinned groups sort ahead of the rest. Both survive a reload.
- **Group sessions.** Group order, colour, icon, collapsed and pinned state, and each
  tab's group all restore from the store on boot.
- **Delete semantics.** Deleting a group ungroups its tabs and keeps every document,
  enforced by the foreign key and by the Dexie adapter, and exercised through the
  interface below.

## What I ran

| Check | Result |
| --- | --- |
| `tsc --noEmit`, strict | clean |
| `vitest run` | 65 passed: 15 core, 20 tab/group unit tests, 15 SQLite conformance, 15 Dexie conformance |
| Group end to end in Chrome | boot shows one "Default" group with one tab; Ctrl+T twice gives three tabs in it; "New group" creates a second group and moves the active tab in; a swatch recolour changes the header and survives a reload (blue then red); collapsing the default group drops the visible tabs from 3 to 1; after a reload both groups, the red colour and the collapsed state are back; deleting the second group leaves one group and three tabs, so no document was lost; zero console errors |

## Defects found and fixed while building this

- A tab whose group had been deleted could vanish from the strip. `groupTabs` now
  collects orphans into the ungrouped bucket, and a unit test pins that behaviour.
- Reordering while a group was collapsed computed positions against hidden tabs. The
  reorder plan is now built from the visible tabs only.

## Not done, on purpose

Group context menus (Phase 4 registry), a searchable icon picker over the full Lucide
set (a fixed list of twelve ships now), and dragging a whole group to reorder it
(groups reorder by pin and creation order today).

## Next

Phase 4: the shared context-menu engine, with the tab, group, editor, selection, media
and workspace scopes defined once and rendered by one host.
