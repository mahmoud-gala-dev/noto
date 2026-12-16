# NOTO: Phase 0

**Architecture report, data models, storage and security design, testing plan, roadmap.**
Status: awaiting your approval. No application code has been written.
Prepared: 16 December 2026. Scope: Phase 0 only, per section 22 of the specification.

---

## 0. What is in this document, and the three answers I need first

This is the Phase 0 deliverable the spec asks for: architecture report, dependency report, database schema, tab group data model, context menu architecture, typography settings model, background customization model, storage strategy, security report, testing plan, implementation roadmap.

Two artefacts ship with it and are not illustrations. Both were executed today:

- `schema.sql`: the full local-store schema. It applies cleanly to SQLite, and the constraints that protect your data (a group cannot be the default twice, a colour cannot be an invalid hex, deleting a group does not delete documents) were tested by inserting real rows and watching them fail or pass as intended. Details in section 13.
- `models.ts`: the shared Zod + TypeScript models for tab groups, typography, backgrounds and the command registry. It typechecks under strict TypeScript 7.0.2 with Zod 4.6.7, and its pure functions (ordering keys, typography inheritance, contrast ratio, background style) were run and their outputs checked.

**The three decisions that change Phase 1, if nothing else:**

1. **UI language.** The spec is in English and Windows 11 Notepad is left-to-right, but every tool you own is Arabic-first RTL. I recommend building both: English default, full RTL and Arabic strings from day one through a translation layer, so it is a switch rather than a rewrite. If you want Arabic as the default interface, say so now, because it changes every layout from Phase 2.
2. **Where NOTO lives.** There is no NOTO repository today (section 1). I recommend a new repository `noto` under `mahmoud-gala-dev`, private until it does something worth showing, with the monorepo structure from your section 1.
3. **How big Phase 1 is allowed to be.** The specification is roughly a 12-phase product: two apps, two editors, workspaces, sync, a backend. I will not compress it into a weekend build that looks finished and loses data. Section 12 has the honest phase map, and section 14 asks whether you want the full 12 phases or a smaller v1 that stops after tab groups, editors, typography and backgrounds, with workspaces and sync afterwards.

Everything else in this document is a proposal you can approve as-is or change line by line.

---

## 1. Repository inspection

The spec says to inspect the existing repository before touching anything. I did, and the honest finding is that **there is no existing NOTO repository**.

What I checked:

- The connected GitHub account (`mahmoud-gala-dev`, default account) and all 100 repositories it can see. No repository named `noto` or NOTO, in any casing.
- Your message history for earlier NOTO specifications. Nothing. The only "Noto" in the archive is Noto Kufi Arabic, a font you discussed on 15 December for the dev-toolbox site. So "this specification supersedes previous versions" refers to a spec written elsewhere; there is no earlier NOTO build here to preserve.
- The closest existing code, which I read rather than assumed:
  - **`nootbad`** (public, JavaScript, last updated 9 December). 111 source files, about 11,950 lines. React 18.3.1, Vite 5.4.11, `sql.js` 1.10.3, `highlight.js`. Its notepad is `src/apps/Notepad.jsx`, 309 lines: flat notes with title, body, tags, folder, reminder; markdown preview through a hand-written `md.js`; revisions; an 8-tab strip whose order lives in `localStorage`; right-click menus through `ctxmenu.jsx`; a virtualised list. Storage is a `sql.js` WASM database persisted as a single blob (`main.sqlite`) inside IndexedDB, with numbered migrations.
  - **`ask`** (TypeScript, PWA, "prompt, snippet and notes manager, Arabic-first") and **`ideanote-pro`** (TypeScript, "sentence-based ideas workspace"). Different products, different storage, no planned code reuse.

**Conclusion: NOTO is greenfield.** There is nothing to preserve and nothing to break, so the "preserve existing working features" rule costs us nothing, and the Phase 1 foundation can be built to the spec instead of being bent around a 12k-line single-page app.

One thing I cannot rule out from here: a private TypeScript repository called `remix-of-remix-of-remix-of-remix-of-smart-notes-hub`, under the account `devrx54-dotcom`, last updated 17 May 2026, no description. It is the only other notes-related repository visible to me. It sits under a different account and predates this request by seven months, so I did not treat it as the NOTO codebase and did not read its code. If NOTO is meant to continue that work, tell me and this phase changes.

The inheritance that does matter is the lessons, and I am designing against them explicitly:

| Lesson from `nootbad` | What NOTO does instead | Where |
| --- | --- | --- |
| Whole database rewritten as one blob on every save | Row-level writes in a real SQLite file (desktop) or per-table object stores (web); one document write touches one row | 9 |
| Tab state in `localStorage`, notes in SQL, no single source of truth | Everything durable lives in one store; `localStorage` holds nothing but a UI preference cache | 4, 9 |
| Plain JavaScript, no type checking | Strict TypeScript, Zod at every boundary (store, IPC, import, sync) | 2, 3 |
| Formatting lost when switching views (markdown preview only) | Two stored representations with an explicit, announced conversion guard | 2.5 |
| Data durability was the weakest part of a 6.7/10 review | Crash-recovery journal, revision history, verified backup and restore, adapter conformance tests | 9, 11 |

---

## 2. Architecture

### 2.1 Shape

Two apps, one codebase, your package tree kept as written, with two additions explained in 2.7.

```
apps/
  web/         React + Vite + PWA (browser)
  desktop/     Electron main + preload, packages apps/web as the renderer
packages/
  shared-types/   ids, branded types, entity types, DTOs. No dependencies.
  core/           domain logic: commands, tab and group operations, ordering,
                  typography and background resolution, contrast, search,
                  import/export, migrations list.
  storage/        Store port + SQLite adapter (desktop) + Dexie adapter (web).
  editor/         CodeMirror 6 host, Tiptap host, EditorHost switch, markdown
                  bridge, media nodes.
  ui/             design system: shell, tab bar, group headers, sidebar,
                  settings panels, context menu host (Radix-based).
  customization/  the settings model + panels for typography and backgrounds.
  themes/         app themes, editor themes, palettes, preset backgrounds.
  sync/           SyncTransport port + local outbox; no network client until Phase 10.
  platform/       PlatformBridge port (files, window, clipboard, dialogs, paths).  [addition]
  i18n/           message catalogues, direction (ltr/rtl), number and date format. [addition]
backend/
  api/ auth/ sync/   Node + Fastify + Postgres. Not started before Phase 10.
docs/ tests/
```

### 2.2 The one rule that keeps it from rotting

Dependencies point one way only:

```
shared-types  ->  core  ->  { storage, editor, customization, themes, sync, platform, i18n }  ->  ui  ->  apps/*
```

`core` never imports React, never imports Electron, never imports Dexie or `better-sqlite3`. `ui` never imports a storage adapter. Apps wire implementations into ports. This is enforced mechanically with an import-boundary lint rule in CI (a failing build, not a code-review habit), so the "strict separation" the spec asks for survives contact with deadlines.

### 2.3 Ports and adapters (why this is not over-engineering)

Four interfaces carry every platform difference. Each has exactly two implementations.

| Port | Desktop | Web |
| --- | --- | --- |
| `Store` | SQLite in the Electron main process, called over typed IPC | Dexie over IndexedDB, same method signatures |
| `BlobStore` (attachment bytes) | files under `userData/attachments/<sha256>` | blobs in an IndexedDB store |
| `PlatformBridge` | native dialogs, window controls, OS font enumeration, file paths | File System Access API where available, download fallback |
| `SyncTransport` | HTTP client (Phase 10) | same |

`Store` is the important one. It is a small set of methods (`getDocument`, `putDocumentBody`, `listTabs`, `moveTab`, `putGroup`, ...), not a query language, so the Dexie side is not asked to emulate SQL. The conformance suite in section 11 runs the same tests against both adapters, which is what stops the web build from quietly behaving differently from the desktop build.

### 2.4 State, in three layers

1. **Durable** (SQLite / Dexie): documents, bodies, groups, tabs, sessions, preferences, revisions, attachments. Survives restart and crash. Written through `Store`.
2. **Session** (in memory, mirrored to the store on change): which tabs are open, active tab, per-tab cursor and scroll, group collapse state, panel sizes. Rehydrated on boot; mirrored so a crash does not lose the workspace.
3. **Transient** (in memory only): hover, drag preview, open menus, selection. Losing these on crash is correct behaviour.

A small store (Zustand) holds layers 2 and 3. Document text is never only in memory: the editor's own state is the live copy, and it is flushed to layer 1 on the debounce described in section 9, which is what the spec's "do not store document content only in memory" demands.

### 2.5 Switching editor modes without losing formatting

This is the one place where the spec's two rules collide: "support safe switching between editor modes" and "never silently discard unsupported formatting". Rich text (Tiptap JSON) and code text are not losslessly convertible in either direction. Anything that claims otherwise is lying to the user.

So the design makes the conversion explicit instead of pretending:

- A document stores **both** representations plus `format`, which says which one is authoritative, and `rich_stale`, which says the other one is out of date (`document_bodies` in `schema.sql`).
- **Rich → code** is allowed and never destroys anything: the code view shows a plain-text serialisation (headings as `#`, lists as `-`, links as `[text](url)`), and the rich snapshot is kept untouched. Switching back offers "restore the rich version" while `rich_stale = 0`.
- **Code → rich** is offered only when the text parses as the supported markdown subset. If it does not, the app refuses with a reason ("this document has HTML tables that the rich editor cannot represent") rather than dropping the unsupported parts.
- Any conversion that would discard content asks first, names what would be lost, and writes a revision before it happens, so the pre-conversion state is one click away in history.

### 2.6 Performance budgets (spec section 18)

| Case | Budget | How |
| --- | --- | --- |
| Boot to restored session, 200 tabs | under 1.5 s | tab rows are metadata only (`documents` + `tabs`), bodies load on activation |
| Tab switch | under 80 ms perceived | keep last 5 editor states warm, virtualise the strip, no re-render of the editor host |
| Keystroke in a 1 MB document | under 16 ms | CodeMirror and Tiptap both handle this natively; nothing global re-renders per keystroke |
| Autosave | under 5 ms of main-thread work | debounce + row-level write, no whole-database rewrite |
| Group colour change | under 16 ms | colour is a CSS custom property on the group header, not a re-render of tabs |
| Search across 1,000 documents | under 150 ms | FTS5 on desktop, a normalised index on web, both fed by the same save path |

Virtualisation of the tab strip and the sidebar uses one dependency (`@tanstack/react-virtual`), not hand-rolled scroll maths.

### 2.7 Three deliberate additions to your tree

I am not silently changing your architecture, so these are listed for approval:

1. **`packages/platform`**: a `PlatformBridge` port. Without it, `apps/desktop` leaks into `ui` the first time someone needs "save as" or "show in folder", and the web build breaks.
2. **`packages/i18n`**: because of the Arabic question in section 0. Retrofitting RTL after Phase 6 is a rewrite of every layout; adding a message catalogue now is cheap.
3. **A `document_bodies` table separate from `documents`**: so a sidebar or tab strip with hundreds of entries never loads document text. This is the difference between a fast app and a sluggish one at the scale the spec asks for.

Everything else in the tree is exactly as you wrote it.

---

## 3. Dependency report

Versions were read from the npm registry today, 16 December 2026, not from memory. Where a package's `latest` tag is a pre-release I say so, because installing "latest" would then ship a release candidate.

### 3.1 Runtime

| Package | Version | Licence | Used for | Note |
| --- | --- | --- | --- | --- |
| `react` / `react-dom` | 19.3.1 | MIT | UI | |
| `vite` | 8.4.4 | MIT | build for both apps | |
| `electron` | 45.7.0 | MIT | desktop shell | Electron supports only recent majors; plan a quarterly upgrade review, pin the major |
| `typescript` | 7.0.2 | Apache-2.0 | all packages | Current stable is a major jump; Phase 1 pins 7.0.2 and runs a toolchain smoke test (tsc, vite, vitest, electron-builder) before locking it |
| `tailwindcss` | 4.3.5 | MIT | styling | v4 is CSS-first configuration; check the shadcn/ui generator output against it in Phase 1 |
| `@tiptap/react`, `@tiptap/starter-kit`, `@tiptap/extension-youtube` | 3.35.2 | MIT | rich editor | core extensions are MIT; some Tiptap extensions are commercially licensed, so any extension beyond the core set gets its licence checked before use |
| `codemirror`, `@codemirror/state`, `@codemirror/view` | 6.0.2, 6.7.6, 6.44.3 | MIT | code editor | language packs are separate `@codemirror/lang-*` packages, added per language in Phase 5 |
| `dexie` | 4.4.7 | Apache-2.0 | web storage | |
| `better-sqlite3` | 13.2.0 | MIT | desktop storage | native module, needs a rebuild against Electron's ABI; alternative is Node's built-in `node:sqlite`, which I will evaluate in Phase 1 rather than assume |
| `zod` | 4.6.7 | MIT | validation at every boundary | used in `models.ts`, verified today |
| `lucide-react` | 1.92.0 | ISC | icons | icon names are the stored identifier; SVG markup is never stored |
| `@dnd-kit/core` | 6.3.1 | MIT | tab and group drag and drop | |
| `@radix-ui/react-context-menu` | 2.4.4 | MIT | the one context-menu primitive | keyboard, focus and viewport behaviour come from here |
| `class-variance-authority` | 0.7.1 | Apache-2.0 | shadcn/ui variant styling | |
| `@tanstack/react-virtual` | 3.15.0 | MIT | virtualised tab strip and sidebar | |
| `zustand` | 5.1.0 | MIT | session and transient state | |
| `dompurify` | 3.5.1 | MPL-2.0 OR Apache-2.0 | sanitising pasted and imported HTML | MPL-2.0 is file-level copyleft, fine for linking; the alternative is the Apache-2.0 branch |
| `ulid` | 3.0.2 | MIT | sortable client-side ids | ids are generated offline, so two devices never collide |
| `highlight.js` | 11.x | BSD-3-Clause | optional: static highlighting in exports and previews | not needed if CodeMirror covers all in-app highlighting |

### 3.2 Development

| Package | Version | Licence | Used for |
| --- | --- | --- | --- |
| `vitest` | 5.1.2 | MIT | unit and integration tests |
| `@playwright/test` | 1.66.0 | Apache-2.0 | end-to-end, web and Electron |
| `electron-builder` | 26.18.0 | MIT | Windows packaging |
| `pnpm` | 12.29.0 | MIT | monorepo workspace manager |
| `shadcn/ui` | not an npm package | MIT (generated code) | components are copied into `packages/ui`, not installed |

### 3.3 Deferred until Phase 10 (sync backend)

| Package | Version | Licence | Note |
| --- | --- | --- | --- |
| `fastify` | 5.12.10 | MIT | API server |
| `pg` | 8.23.1 | MIT | Postgres client |
| `drizzle-orm` | 0.45.4 | Apache-2.0 | typed SQL, no code generation step to keep in sync |
| `argon2` | 0.45.3 | MIT | password hashing (native module) |
| `prisma` | **8.0.0-rc.43** | Apache-2.0 | **not recommended**: npm's `latest` tag currently points at a release candidate; the newest stable tag is 7.10.1. If Prisma is wanted, pin 7.10.1. I recommend Drizzle or plain SQL for a schema this small. |

### 3.4 Rejected, with reasons

- **A UI kit other than shadcn/ui** (MUI, Chakra, Mantine): heavier runtime, harder to make look like Windows 11, and you named shadcn.
- **`sql.js` for desktop** (what `nootbad` uses): whole-database-in-WASM rewrites the file on every save. That is the durability problem NOTO exists to avoid.
- **A single cross-platform storage library** (e.g. one wrapper over both SQLite and IndexedDB): the abstractions leak on transactions and migrations, and the two targets differ exactly where correctness matters.
- **A cloud-sync-first design**: local editing must keep working when sync fails, so sync is an optional adapter over a local store that already works alone.

### 3.5 What that costs

The dependency set is deliberately small: 24 packages in the table above, all permissively licensed, no analytics, no telemetry, no network calls in the base app. Phase 1 will pin every version in `pnpm-lock.yaml` and add a `license-check` CI step that fails on a copyleft runtime dependency.

---

## 4. Database schema

The full DDL is in `schema.sql`, next to this report. It covers every entity from section 13 of your spec: `workspaces`, `folders`, `documents`, `document_bodies`, `document_preferences`, `attachments`, `document_revisions`, `tab_groups`, `open_sessions`, `tabs`, `user_preferences`, `sync_devices`, `sync_operations`, plus `schema_migrations`, `edit_journal` (crash recovery) and `document_search` (FTS5).

### 4.1 Decisions worth arguing about

| Decision | Why |
| --- | --- |
| **ULID text ids** generated on the client | Sortable by creation time, no coordination needed, so a document created offline on the desktop and one created in the browser cannot collide. Integer autoincrement cannot do this. |
| **Timestamps as integer epoch milliseconds, UTC** | No timezone ambiguity, cheap comparisons, and the browser and SQLite store the same value. Cairo summer time never enters the database. |
| **Fractional index `position` strings** (`'h'`, `'q'`, `'l'`) instead of integer ranks | Reordering one tab writes one row. With integer ranks, every drag rewrites all siblings, and two devices reordering at once produce a conflict cascade. |
| **`deleted_at` tombstones, not hard deletes** | Sync needs to know that a document was deleted, not merely absent. Hard deletion only happens in an explicit "empty trash" step. |
| **`documents` (metadata) split from `document_bodies` (text)** | Listing 500 tabs must not read 500 documents. This is the single biggest reason the app stays fast at the scale the spec asks for. |
| **`document_preferences` as its own table, one row per document** | Per-document background, fonts and editor theme, without widening the document row and without touching any other document. |
| **Two unique partial indexes for invariants** | `ux_tab_groups_default` allows at most one default group per workspace; `ux_folders_sibling_name` stops two identical names in one folder. Both are enforced by the engine, not by hope. |
| **`ON DELETE SET NULL` from tabs to groups, `CASCADE` from tabs to documents** | Deleting a group ungroups its tabs and keeps them open. Deleting a document closes its tabs. The rule "group operations must not delete documents" is a foreign key, not a code review. Verified in section 13. |
| **FTS5 with `remove_diacritics 2`** | Arabic search has to match أ / ا / إ and ignore tashkeel, otherwise search is useless in the language you actually write in. |
| **`json_valid()` CHECK on every JSON column** | A malformed preference blob is caught at write time, not at the next boot when the app cannot parse its own settings. |

### 4.2 The parts people forget

- **Migrations** are numbered files (`0001_initial.sql`, `0002_....sql`), applied in one transaction each, recorded in `schema_migrations`, forward-only. No destructive migration ships without a backup step before it. The Dexie adapter has a parallel `version(n).stores(...)` bump for the same change, and the conformance suite (section 11) proves both landed.
- **Postgres mirror** (Phase 10) keeps the same logical tables with `user_id` on every row, `BIGINT` for the millisecond timestamps, `JSONB` for the JSON columns, and row-level security so a token from one account cannot read another account's documents. `rev` is the conflict token: a write carries the `base_rev` it read, and the server rejects it if the row moved on.
- **Revisions** are written on autosave close, on manual save, before a destructive conversion, on restore, and on recovery. Retention: every revision from the last 24 hours, then one per hour for 30 days, then one per day, with a hard cap of 200 per document so history cannot eat the disk.
- **Search index** (`document_search`) is written by the same save path that writes the body, so desktop FTS5 and the web index cannot drift from the text.

---

## 5. Tab group data model

Your section 4 lists nine fields; the model keeps all of them and adds what the rest of the spec needs to work.

```ts
export const TabGroupSchema = z.object({
  id: IdSchema,                                  // ULID
  workspaceId: IdSchema.nullable(),              // null = group spans workspaces
  name: z.string().trim().min(1).max(60),
  colorToken: PaletteTokenSchema.default('custom'), // blue | purple | ... | custom
  colorHex: HexColorSchema,                      // resolved colour, always valid #RRGGBB
  icon: IconNameSchema.nullable(),               // lucide name, never markup
  position: PositionSchema,                      // fractional index
  collapsed: z.boolean().default(false),
  pinned: z.boolean().default(false),
  isDefault: z.boolean().default(false),
  createdAt: z.number().int().nonnegative(),
  updatedAt: z.number().int().nonnegative(),
  deletedAt: z.number().int().nonnegative().nullable(),
})
  .refine((g) => g.updatedAt >= g.createdAt, ...)
  .refine((g) => !(g.isDefault && g.deletedAt !== null), ...);
```

Invariants, each enforced somewhere real:

| Invariant | Enforced by |
| --- | --- |
| Colour is always a valid hex | Zod at the boundary, `CHECK (color_hex GLOB '#......')` in SQLite |
| One default group per workspace | partial unique index `ux_tab_groups_default` |
| Name is never empty, never 200 characters | Zod |
| Icon is a name, never SVG | `IconNameSchema` plus a runtime check against the icon map; user-supplied SVG is never stored or rendered |
| Deleting a group keeps its tabs and documents | `ON DELETE SET NULL` on `tabs.group_id`; verified by inserting a group, a tab and a document, deleting the group, and confirming document = 1, tab = 1, group = null |
| Colour is never the only identifier | the UI always renders icon + name; colour is an accent (spec section 4 and accessibility section 17) |
| A colour follows the app theme | the group stores the palette token; the resolved hex is chosen from `GROUP_PALETTE[token]`, choosing its light or dark entry, so a group stays legible when the app switches to dark mode. A custom pick stores `colorToken: 'custom'` and the literal hex. |

Delete semantics, spelled out because this is where data gets lost:

1. **Delete group** → tabs move to the default group (or become ungrouped), documents untouched. If it was the default group, the next pinned group becomes default, or a new "Default" group is created first.
2. **Close group tabs** → tabs close; documents remain in the workspace, and the closed set goes into "recently closed" so it can be restored as a group.
3. **Delete workspace** → documents move to a "Loose documents" workspace, not to the bin, unless the user confirms deletion of contents explicitly.

---

## 6. Context menu architecture

The spec's own rule is the design: "do not duplicate context menu business logic across components; create a shared context menu registry with typed action definitions."

### 6.1 Three layers, one owner for behaviour

```
core/commands     the registry: one CommandDefinition per action, typed by scope
ui/menus          menu composition: which command ids appear in which menu, in order
ui/ContextMenuHost one renderer for every right-click and long-press in the app
```

A `CommandDefinition` (from `models.ts`, verified to typecheck) is:

```ts
interface CommandDefinition<S extends CommandScope> {
  id: string;                 // 'tab.closeOthers'
  scope: S;                   // 'tab' | 'tabGroup' | 'editor' | 'selection' | 'media' | 'workspaceNode'
  titleKey: string;           // i18n key, not a literal string
  icon?: IconName;
  shortcut?: string;          // rendered in the menu, and registered from the same definition
  danger?: boolean;           // red treatment, and a confirm by default
  enabled(ctx): boolean;
  disabledReason?(ctx): string;   // tooltip + screen-reader text when disabled
  run(ctx): void | Promise<void>;
  children?(ctx): readonly string[];  // submenu contents, resolved from the same context
}
```

The context object is typed per scope, so `run` cannot reach for a field that the scope does not have. The tab menu, for instance, receives `{ tabId, documentId, groupId, pinned, dirty }`; the editor menu receives `{ documentId, editorType, canUndo, canRedo, hasSelection }`.

### 6.2 What that buys

- The **tab context menu**, the **Ctrl+W shortcut**, and any **toolbar button** for "close other tabs" call the same `tab.closeOthers` command. One implementation, one test.
- Every menu in section 6 of your spec (tabs, groups, editor, selection, media, workspace/folder) is a list of command ids in `ui/menus/*.ts`. Adding an action means adding one definition and one id to a list.
- `enabled` plus `disabledReason` gives you the spec's "disabled actions" without dead grey items that do not explain themselves.
- A test can iterate the registry and assert every command has a title key, a scope, and an enabled-predicate test, so no command ships without coverage.

### 6.3 The renderer

One `<ContextMenuHost>` built on Radix's context-menu primitive, which supplies the hard parts the spec lists: Escape to close, arrow-key navigation, submenus with hover intent, separators, viewport collision handling (menus flip near the bottom and right edges), and focus return to the element that opened them. Touch devices get the same command list rendered as a bottom sheet on long-press, from the same registry, which is the "touch-friendly alternative" the spec asks for without a second implementation.

Platform note: inside Electron the menu is DOM-rendered, not a native `Menu`, because the same code has to work in the browser build. It is styled to feel native (Windows 11 density, 32 px rows, 13 px type) and keyboard behaviour comes from Radix.

---

## 7. Typography settings model

### 7.1 Scopes, resolved by inheritance

The spec asks for four scopes: global application defaults, workspace defaults, document settings, and selection-level rich-text formatting. The model makes "unset" explicit as `null`, so a document inherits from its workspace and a workspace inherits from the app, instead of every write copying values down the tree.

```ts
resolveTypography([appDefaults, workspaceDefaults, documentPrefs])
```

`resolveTypography` was run today with three layers: app `{ fontSizePx: 15, fontColor: '#222222', headingColors: { h1: '#111111' } }`, workspace `{ fontSizePx: 18 }`, document `{ headingColors: { h2: '#333333' }, lineHeight: 1.7 }`. Output: `18px`, colour `#222222`, line height `1.7`, headings `{ h1: '#111111', h2: '#333333' }`. Document beats workspace, workspace beats app, and heading colours merge key by key instead of replacing the whole map.

Selection-level formatting is different: it is inline rich-text marks inside the document body (Tiptap marks), not a preference row. The panel edits defaults; the toolbar edits the selection. Conflating them is how editors end up "forgetting" a font.

### 7.2 The model

| Field | Range / values | Note |
| --- | --- | --- |
| `fontFamily` | name matching `[A-Za-z0-9 -]{1,64}` and present in the font allowlist | a name, never a CSS value; unknown fonts are rejected, so nothing user-typed reaches a style attribute |
| `fontSizePx` | 8-96 | the panel shows a dropdown of steps plus +/- buttons, both writing this number |
| `fontWeight` | 300, 400, 500, 600, 700 | only weights the bundled fonts actually ship, so no faux-bold |
| `fontColor`, `headingColors` | `#RRGGBB` | heading colours keyed `h1..h6`, plus `code` |
| `lineHeight` | 1.0-2.5 | |
| `letterSpacingPx` | -2 to 10 | |
| `paragraphSpacingPx` | 0-64 | |
| `textAlign` | left, center, right, justify | |
| `textDecoration`, `fontStyle` | none/underline/line-through, normal/italic | |
| `editorTheme` | id from the theme package | code documents only |

### 7.3 Safety and the plain-text case

- Settings become a **style object** (`typographyToStyle`), applied to the editor root. The app never concatenates a CSS string from user input, so the spec's "do not inject unsafe CSS" is structural rather than filtered.
- Fonts are resolved against an allowlist built from bundled fonts plus (desktop only) OS-installed families read through the preload bridge. Nothing outside it can be selected, so a document cannot smuggle in `url(...)`.
- For plain-text and code documents the typography applies at the document level only: family, size, colour, line height, wrap. No marks are written into the text, because inserting anything into a code file to carry formatting is corruption.
- Contrast: if a chosen text colour fails 4.5:1 against the document background, the settings panel shows the measured ratio and offers the nearest readable alternative. `readableTextColor` returns `{ color, ratio, meetsMinimum }`, so the UI can be honest instead of silently shipping grey-on-grey.

---

## 8. Background customization model

### 8.1 Three independent layers

The spec is emphatic that a document background must not repaint the application, so they are three separate settings with three separate owners:

| Layer | Owner | What it controls |
| --- | --- | --- |
| App theme | `user_preferences` key `theme` | window chrome, sidebar, menus, light/dark/system, accent colour |
| Editor surface | `user_preferences` key `editorSurface` | the panel the editor sits on, shared by all documents |
| Document background | `document_preferences.background` | this document only, `{ kind: 'inherit' }` by default |

`{ kind: 'inherit' }` is the default for every document, which is why a new document looks normal and why "reset to default" is a single write of `inherit`, not a hunt for what the value used to be.

### 8.2 The model

```ts
BackgroundSchema = discriminatedUnion('kind', [
  { kind: 'inherit' },
  { kind: 'preset',   presetId, opacity },
  { kind: 'solid',    color, opacity },
  { kind: 'gradient', from, to, angleDeg, opacity },
])
```

Ten presets, with the actual values (they are in `models.ts` as `BACKGROUND_PRESETS`, so the UI, the export and the tests all read one list):

| Preset | Value | Surface |
| --- | --- | --- |
| Dark Graphite | `#1b1d21` | dark |
| Midnight Blue | gradient `#0b1b33` to `#132a4a`, 160 degrees | dark |
| Deep Purple | gradient `#1d1230` to `#2f1b4d`, 160 degrees | dark |
| Forest Green | `#13251b` | dark |
| Warm Cream | `#f6efe1` | light |
| Soft White | `#fbfbfa` | light |
| Light Gray | `#eceef1` | light |
| Ocean Blue | gradient `#e6f1fb` to `#cfe4f7`, 160 degrees | light |
| Lavender | `#efe9fb` | light |
| Sand | `#eee4d3` | light |

`backgroundToStyle` returns a style object (`backgroundColor`, or `backgroundImage: linear-gradient(...)`, plus `opacity`). Verified output for Midnight Blue: `{"backgroundImage":"linear-gradient(160deg, #0b1b33, #132a4a)","opacity":"1"}`. No string is ever assembled from user text, so a custom hex cannot become a declaration.

### 8.3 Readability is measured, not assumed

Each preset declares `surface: 'light' | 'dark'`. On selection the panel computes the real contrast ratio between the background and the current text colour, using the WCAG relative-luminance formula in `models.ts`:

- White on black measures 21.00, the maximum, which is the sanity check that the formula is right.
- Soft White `#fbfbfa` against pure white measures 1.04, which is why the preset list is not ten shades of white: the panel would flag every one of them.
- Default text on `#fbfbfa` resolves to `#111111` at 18.24:1; on Dark Graphite it resolves to `#ffffff` at 16.88:1.

Below 4.5:1 the panel warns and offers the readable alternative. It does not silently override the user's choice, and it does not let the editor become unreadable without saying so. Gradients are checked at both stops and the worse of the two is reported.

### 8.4 Opacity, and what it is not

`opacity` applies to the background layer only, a translucent panel over the app surface, never to the text. It is stored per document, so a graph-paper style note and a plain document can coexist. Where a platform cannot honour it, the web build falls back to the flattened colour rather than a half-rendered panel.

---

## 9. Storage strategy

### 9.1 The write path, in order

```
keystroke -> editor state (memory, live)
          -> debounce 600 ms idle, or 2 s of continuous typing
          -> Store.putDocumentBody(documentId, body, expectedRev)
              one transaction: document_bodies + documents.rev/updated_at
              + edit_journal row cleared
              + search index row
          -> revision snapshot if 5 min elapsed or the document is closing
```

The numbers are proposals, not laws; Phase 9 tunes them against the performance budgets in 2.6.

### 9.2 Guarantees

| Requirement (spec 14) | How |
| --- | --- |
| Automatic saving | the debounce above; no unsaved state older than about 2 s while typing |
| Debounced writes | coalesced per document; a burst of typing is one write |
| Transactional operations | one transaction per document save, per group operation, per tab move |
| Crash recovery | `edit_journal` holds the last dirty body. On boot, journal rows produce a "recover unsaved changes" prompt that restores the exact text, and `documents.body_state = 'recovering'` marks the document until the user accepts or discards |
| Session restoration | `open_sessions` + `tabs` with per-tab cursor and scroll; 200 tabs in under 1.5 s |
| Revision history | as described in 4.2 |
| Database migrations | numbered, transactional, forward-only, with a backup before a destructive one |
| Backup | desktop: `VACUUM INTO` a timestamped file plus the attachments directory; web: one zip of JSON tables plus blobs |
| Restore | the inverse, validated by the same Zod schemas that guard imports, into an empty database, then a swap |
| Import / export | a documented JSON format per document, plus markdown export that states what it drops |
| Never lose content to a theme, font, group move or reorder | those operations write only preference, group and position rows. They cannot touch `document_bodies` by construction: the store methods do not accept a body argument |

### 9.3 Attachment bytes

Metadata in `attachments`, bytes addressed by SHA-256 so pasting the same screenshot twice stores one file. Desktop: `userData/attachments/<sha256>`, served to the renderer through a custom protocol, never a raw `file://` path. Web: an IndexedDB blob store. Missing files are detected on load and shown as a broken attachment with a re-link action, not as a silent blank.

### 9.4 What happens when sync fails

Sync is a queue, not a dependency. Edits append to `sync_operations` with `status = 'pending'`; a failed network call marks rows `failed` and the local database stays authoritative. There is no lock, no spinner that blocks writing, and no scenario where a sync failure prevents saving.

---

## 10. Security report

### 10.1 Electron (spec 16)

| Control | Setting |
| --- | --- |
| Context isolation | `contextIsolation: true` |
| Node integration | `nodeIntegration: false`, `nodeIntegrationInWorker: false`, `nodeIntegrationInSubFrames: false` |
| Sandbox | `sandbox: true` for the renderer |
| Preload bridge | one `contextBridge.exposeInMainWorld` surface, each method a named operation with a Zod-validated payload. No generic `invoke(channel, ...)` escape hatch |
| IPC validation | every handler validates its arguments with Zod, checks `event.senderFrame` is the app's own frame, and rejects anything else |
| Filesystem | the renderer never receives a path it can act on. Attachments are content-addressed ids; export and import go through main-process dialogs |
| Navigation | `will-navigate` blocked outside the app origin, `setWindowOpenHandler` denies by default, external links open in the system browser after an `http`/`https` check |
| Webviews | `will-attach-webview` denied; no `<webview>` in the codebase |
| Permissions | `session.setPermissionRequestHandler` denies everything except clipboard read, which is user-initiated |
| CSP | `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: noto-asset:; frame-src https://www.youtube-nocookie.com; object-src 'none'; base-uri 'none'`. The one concession is `'unsafe-inline'` for styles, which Radix positioning needs; it is style-src only |
| Updates | no auto-update until Phase 12, and then only over HTTPS with a pinned publisher |

### 10.2 Web (spec 16)

- **HTML sanitisation**: pasted and imported HTML passes through DOMPurify with an allowlist that matches the Tiptap schema. Anything outside it is dropped with a visible notice, not silently.
- **XSS**: React escaping everywhere. The only `dangerouslySetInnerHTML` in the app is the sanitised import preview, tested with a payload suite (script tags, `onerror`, `javascript:` URLs, SVG `onload`, malformed nesting).
- **URLs**: `http`, `https` and `mailto` only, scheme-checked after parsing, never by string prefix. `javascript:` and `data:` are rejected in links; `data:` images are allowed only for pasted bitmaps that were re-encoded.
- **Embeds**: YouTube only, via `youtube-nocookie.com` in a sandboxed iframe with `allow="encrypted-media; picture-in-picture"` and no `allow-same-origin`. The parser accepts `watch?v=`, `youtu.be/`, `shorts/` and `embed/` and rejects everything else.
- **Icons**: Lucide by name. A document cannot carry SVG markup, so the "no arbitrary executable SVG" rule is a type, not a filter.
- **Imports**: a file is untrusted input. Size cap, schema validation with Zod, unknown fields stripped, embedded scripts never executed, attachments written to the blob store rather than to a path taken from the file.
- **Never execute document content as code**: no `eval`, no `new Function`, no dynamic `import()` of document data, and the CodeMirror view is a text editor, not a runner.

### 10.3 Sync backend (Phase 10)

Argon2id password hashing, short-lived access tokens with rotating refresh tokens, per-device registration, TLS only, rate limits on auth, per-user row scoping in Postgres, and no document content in logs. Attachments are uploaded as opaque blobs with a server-side MIME sniff and a size cap.

### 10.4 Threat table

| Threat | Impact | Mitigation | Verified in |
| --- | --- | --- | --- |
| Malicious imported HTML | script execution in the app origin | sanitise, schema allowlist, CSP | Phase 7 |
| Malicious pasted image or SVG | stored XSS | re-encode bitmaps, never render SVG | Phase 7 |
| Compromised renderer | filesystem access | sandbox, no node, typed IPC only | Phase 11 |
| Malicious attachment path | write outside the data directory | content-addressed names only | Phase 7 |
| Sync token theft | read another account's notes | short tokens, device binding, row-level security | Phase 10 |
| Malicious YouTube URL | arbitrary iframe | strict parser, nocookie origin, sandbox | Phase 7 |
| Font injection via settings | CSS injection | allowlist plus style objects | Phase 6 |

---

## 11. Testing plan

### 11.1 Layers

| Layer | Tool | What it covers |
| --- | --- | --- |
| Unit | Vitest | ordering keys, typography resolution, background resolution, contrast, command enable/disable logic, group operations, migrations list, import validation |
| Integration | Vitest + in-memory SQLite (`better-sqlite3`) + `fake-indexeddb` | store operations, transactions, crash-recovery journal, revision retention, session restore, tab move between groups |
| Adapter conformance | Vitest, one suite run twice | the same roughly 40 assertions against the SQLite adapter and the Dexie adapter. If the web build diverges, this fails |
| Component | Vitest + Testing Library | menu composition from the registry, panel state, keyboard map |
| End to end | Playwright, web and Electron (`_electron`) | the eleven flows in your section 19 |
| Visual | Playwright screenshots | tab strip, group headers, settings panels, RTL layout, dark mode |

### 11.2 Your section 19 list, mapped

| Required E2E test | What it asserts |
| --- | --- |
| Creating groups | a group appears, is persisted, survives restart |
| Changing group colours | colour changes on the header, other groups unaffected, contrast warning appears when it should |
| Changing group icons | icon changes, name still shown, so colour is never the only cue |
| Dragging tabs between groups | tab lands in the target group, order persists, no duplicate tab |
| Right-clicking tabs | every item works; disabled items explain themselves; Escape closes and focus returns |
| Right-clicking editor content | cut, copy, paste and insert actions dispatch through the registry |
| Customizing backgrounds | document background changes, app theme does not, other documents unaffected |
| Changing font family, size, colour | applies to the document, persists across restart, selection formatting survives a mode switch |
| Reopening the app and restoring preferences | session, tabs, groups, backgrounds and fonts all restored exactly |
| Desktop and web behaviour | the same spec file runs against both targets |

### 11.3 Gates

- Every phase ends with unit and integration green, the conformance suite green, the E2E flows that touch that phase green, and a Markdown completion report stating what was verified and what was not.
- A failing test is fixed or deleted with a written reason. It is never skipped to make a phase look done (spec 21).
- Coverage floors: `core` 90% lines, `storage` 85%, `ui` 60% plus the E2E flows. Coverage is a floor, not a goal.
- Any phase that changes the interface ships screenshots of the real render, inspected at pixel level before it is called done.

---

## 12. Implementation roadmap

Sequenced so nothing is built on top of something unproven, and so the risky parts (storage, editor switching, sync) come before the decorative parts.

| Phase | Scope | Done when | Size |
| --- | --- | --- | --- |
| 1 | Monorepo, pnpm workspaces, strict TS, Vite for web, Electron shell, CI (typecheck, lint, test, import-boundary check), the four ports with stub adapters, design tokens | both apps boot to an empty window; CI green; a document can be created, saved and reloaded through the real store on both targets | M |
| 2 | Shell UI: header, menu bar, tab bar, status bar, editor host with CodeMirror; tab engine (create, close, reorder, duplicate, pin, rename, restore closed, dirty indicators, overflow, shortcuts) | 200 tabs open and switch inside the budgets in 2.6; the session restores after a hard kill | L |
| 3 | Tab groups: create, rename, delete, colours, icons, collapse, pin, reorder, drag tabs in and out, default group, group sessions, the delete semantics in section 5 | the group E2E flows pass; deleting a group provably keeps its documents | M |
| 4 | Context menu engine: registry, composition, host, keyboard, touch sheet, all six scopes wired | every menu in spec section 6 works from one registry; a registry test proves no command lacks a title or a scope | M |
| 5 | Tiptap and CodeMirror integration, the dual-representation switch and its guards, markdown bridge | formatting survives every legal switch; every illegal switch is refused with a reason | L |
| 6 | Typography and background engines and their panels, contrast guard, presets, per-document scoping | changing a document's background provably does not touch the app theme or another document | M |
| 7 | Images, links, YouTube, attachments, media context menu, sanitisation | the XSS payload suite executes nothing; embeds are sandboxed | M |
| 8 | Workspaces, nested folders, favourites, recent, pinned, search, import/export | search finds the right document in Arabic and English; moving a folder never breaks a reference | L |
| 9 | Persistence hardening: autosave tuning, crash recovery, revisions UI, backup and restore, migrations, full conformance suite | killing the process during typing loses nothing; restore reproduces the exact database | M |
| 10 | Optional sync: backend, auth, device registration, sync of documents, groups, preferences and attachments, conflict detection, offline queue | two devices converge; a conflict is presented, never silently overwritten; local editing continues with the network off | XL |
| 11 | Security, accessibility and performance hardening, full regression | the threat table is verified; a keyboard-only walkthrough passes; budgets measured | L |
| 12 | Windows packaging (installer and portable), PWA production release, docs | the build installs on Windows and the PWA installs in the browser | M |

Two notes on honesty in that table. **Phase 10 is the largest and least certain**: it needs a server you do not currently have, and it is the one phase I would want a separate approval and a hosting decision for before writing code. And the sizes are relative effort, not calendar promises; I will not give you a date I cannot hold.

If you want a smaller v1, the natural cut is **Phases 1 to 6 plus 9**: a real notepad with tabs, groups, both editors, backgrounds and fonts, saving reliably, no workspaces and no sync. That is something you can use daily, and the rest follows.

---

## 13. What I actually verified for this report

An architecture document that has never been executed is a wish, so these were run today.

| Check | Command | Result |
| --- | --- | --- |
| DDL applies | `sqlite3 :memory: < schema.sql`, SQLite 3.37.2 | clean; 14 tables, FTS5 shadow tables and all indexes created; `PRAGMA foreign_key_check` empty |
| One default group only | insert a second `is_default = 1` group in the same workspace | rejected: `UNIQUE constraint failed: index 'ux_tab_groups_default'` |
| Colour must be a hex | insert `color_hex = 'blue'` | rejected: `CHECK constraint failed: color_hex GLOB '#......'` |
| Deleting a group keeps documents | delete the group holding a tab, foreign keys on | `docs=1 tabs=1 tab_group_null=1` |
| Models typecheck | `tsc --noEmit --strict` on `models.ts` with TypeScript 7.0.2 and Zod 4.6.7 | clean |
| Ordering keys | `positionBetween` across three inserts | `h < l < q`, strictly ordered |
| Typography inheritance | `resolveTypography` with three layers | document `18px` beats workspace `15px`; heading colours merged to `{h1, h2}` |
| Contrast maths | `contrastRatio('#ffffff','#000000')` | `21.00`, the known maximum |
| Readable text choice | `readableTextColor` on `#fbfbfa` and `#1b1d21` | `#111111` at 18.24:1 and `#ffffff` at 16.88:1, both passing |
| Preset rendering | `backgroundToStyle` on Midnight Blue | `linear-gradient(160deg, #0b1b33, #132a4a)` |
| Schema rejects junk | `TabGroupSchema` with a bad id, empty name, `colorHex: 'blue'`, `updatedAt < createdAt` | all four rejected, with field paths |
| Preferences default | `DocumentPreferencesSchema` with only an id | background `{kind:'inherit'}`, `fontSizePx: null` |

**Not verified, and I will not claim otherwise:** the Electron IPC bridge, both store adapters, Tiptap and CodeMirror integration, the Postgres side, RTL layouts, Windows packaging. Those are Phase 1 and later work. Nothing above is a working application; it is a foundation whose risky assumptions were tested before any code was committed to them.

---

## 14. Decisions I need from you

Each has my recommendation. You can answer with numbers rather than prose.

1. **Repository.** New private repository `mahmoud-gala-dev/noto`, monorepo as in section 2? *Recommend: yes, private until Phase 6.*
2. **Interface language.** English default with Arabic available and RTL supported from day one, or Arabic-first RTL default? *Recommend: English default, Arabic switch, both real.* This affects every layout in Phase 2, so it should be settled first.
3. **Scope.** Full 12 phases, or the smaller v1 (Phases 1 to 6 plus 9) first? *Recommend: smaller v1 first, then decide the rest with a working app in your hands.*
4. **Sync hosting.** Defer sync to Phase 10 with a separate approval, or plan a server now? *Recommend: defer. Local-first first; sync is an adapter over a store that already works.*
5. **Desktop packaging.** Unsigned installer and portable build, with the SmartScreen warning, or buy a code-signing certificate? *Recommend: unsigned for now, revisit before you share the app.*
6. **Web hosting.** GitHub Pages, like your other apps, or Vercel? *Recommend: Pages. It serves a PWA fine and needs no server until sync.*
7. **Bundled fonts.** Open-licensed only: Inter and Cairo and Readex Pro for text, JetBrains Mono for code? *Recommend: yes. No font is bundled without a licence that allows redistribution.*
8. **Migration from `nootbad`.** Should NOTO import your existing notes from `nootbad`'s export file? *Recommend: yes, an importer in Phase 9. It costs about a day and means you can actually switch.*
9. **The three additions in 2.7**: `packages/platform`, `packages/i18n`, and the `document_bodies` split. *Recommend: approve all three.*
10. **Language of the reports.** This document is in English because the specification and the code are. Do you want phase completion reports in English too, or Arabic summaries alongside them?

Say go on Phase 1 and I start with the monorepo, the two apps booting, the store ports with both adapters and their conformance tests, and the shell. I will not write application code before that approval, as your section 22 asks.
