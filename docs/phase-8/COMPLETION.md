# Phase 8 completion report: workspaces and folders

Date: 16 December 2026. Scope: more than one workspace, folders inside a
workspace, and a document that is found by where it lives.

## What exists now

- **Storage.** `createWorkspace`, `renameWorkspace`, `deleteWorkspace`,
  `listFolders`, `createFolder`, `renameFolder`, `moveFolder`, `deleteFolder` and
  `setDocumentFolder` are on `StorePort` and implemented in both adapters. Dexie
  gained version 3 with a `folders` store and a `folderId` index on documents; the
  SQLite side already had the tables from migration 1. The desktop IPC allowlist
  validates all nine calls.
- **Behaviour the conformance suite pins down.** A folder cannot move inside itself
  or one of its own descendants. Deleting a folder keeps its documents and unfiles
  them. Deleting a workspace stops offering it and leaves its documents alone.
  Folders are per workspace: a folder in one is invisible in another.
- **A library panel** (View > Workspaces and folders) with three sections:
  workspaces (switch, rename, delete, add), folders (add, rename, delete, nested
  with indentation), and documents grouped by folder, each row with a "move to"
  select and a click to open.
- **Workspace switching moves the whole surface.** The visible tabs become the tabs
  whose documents belong to that workspace, the groups are that workspace's groups,
  and the active workspace is remembered across a reload. A workspace with no tabs
  gets one seeded document the first time.
- Both languages and RTL: the panel mirrors to the inline-end side and every label
  is translated.

## What I ran

| Check | Result |
| --- | --- |
| `tsc --noEmit` | clean |
| `vitest run` | 115 passed in 10 files (the workspace/folder conformance test is new and runs against both adapters) |
| `pnpm --filter @noto/web build` | built |
| `pnpm build:desktop` | web desktop bundle, main and preload compiled with the new IPC entries |
| Scripted run, headless Chrome | below |

```
initial workspaces   ["Personal"]
after creating Work  workspaces ["Personal","Work"], active "Work", 1 tab
after adding folder  ["Clients"]
after filing a doc   groups [{name:"No folder",docs:1},{name:"Clients",docs:1}]
after reload         active "Work", folders ["Clients"], groups unchanged
in Personal          ["Untitled"] - the Work document is not there
console errors       none
```

The Arabic run on the same build: `dir=rtl`, panel title "المساحات والمجلدات",
sections "المساحات" / "المجلدات" / "المستندات", panel on the inline-end side.

Screenshots: `noto-library.png`, `noto-library-rtl.png`.

## Deliberate decisions

- **One session, many workspaces.** Tabs stay in one open session and are filtered
  by which workspace their document belongs to. That keeps the tab engine from
  Phase 2 unchanged and still gives each workspace its own visible set.
- **Deleting is soft, everywhere.** A deleted workspace or folder is marked, not
  removed, so a document is never lost because its container went away. Nothing in
  this phase can delete a document.
- **Folders nest, but not into themselves.** The guard walks up the parent chain and
  refuses a cycle rather than trusting the UI to prevent it.

## Not done in this phase, on purpose

- No drag and drop of documents between folders: filing is the select in the panel.
- No folder reordering by hand, and no folder colours or icons.
- No search across workspaces yet; that is Phase 9.
- Deleting a workspace has no undo surface in the UI, only the soft delete in
  storage.
- The desktop window has still not been re-captured under xvfb; its bundle compiles
  with the new IPC entries and the renderer is the one proven here.

## What Phase 9 starts on

Search across the current workspace and then across all of them, with results that
jump to the right document and the right place in it.
