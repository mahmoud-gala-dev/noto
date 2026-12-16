# Phase 5 completion report: the rich editor, and the switch to code

Date: 16 December 2026. Scope: Tiptap in `packages/editor`, the rich editor
surface, the editor-type switch with its guard and its confirm, and the storage
work that keeps both representations of a document.

## What exists now

A document can be written as rich text or as code, and the app treats them as two
views of one document rather than two documents.

- `packages/core/src/markdown.ts`: the bridge. `markdownToRich` and
  `richToMarkdown` cover headings, paragraphs, bold/italic/strike/inline code,
  links, bullet and ordered lists, blockquotes, fenced code with a language, and
  rules. Text that would otherwise turn into markdown is escaped, and a node the
  bridge does not know keeps its text instead of disappearing.
- `packages/core`: `richSwitchWarnings` reports the constructs the rich schema has
  no node for (headings deeper than level 3, tables, images, task items, nested
  lists). `fitRichDocument` clamps heading levels to 1-3 and turns an unknown block
  into a paragraph, so a document from anywhere else can never take the editor
  down with a schema error.
- `packages/editor`: `CodeEditor` (CodeMirror 6, unchanged) and `RichEditor`
  (Tiptap 3 StarterKit, heading 1-3, link, toolbar, link row). The rich editor
  produces the markdown projection on every change, so the code view of the same
  document is never stale.
- `packages/storage`: `BodyInput.richStale`, persisted in both adapters. A body now
  carries `text`, `richJson`, `format` and the stale flag, and the shared
  conformance suite proves both adapters store and return all four.
- `apps/web`: `switchEditorType` keeps the rich snapshot when its markdown
  projection still matches the text, re-parses the text when it does not, and asks
  first when the conversion would simplify something. The switch is also a command
  (`editor.switchType`) and a View menu item, so the keyboard and the menu take the
  same path.
- Interface in both languages: the dialog, its reasons, and the menu item are
  translated in English and Arabic, and the dialog follows the document direction.

## What I ran, and what it printed

| Check | Command | Result |
| --- | --- | --- |
| Types | `tsc --noEmit -p tsconfig.json` | clean |
| Unit tests | `vitest run` | 86 passed, 7 files (14 of them the markdown bridge and the switch warnings) |
| Conformance | `packages/storage/test/{sqlite,dexie}.test.ts` | 17 passed each, including "stores both representations of a document and the stale flag" |
| Web build | `pnpm --filter @noto/web build` | built, 1.2 MB js (378 kB gzip) |
| Desktop build | `pnpm build:desktop` | web desktop bundle + main 777 kB + preload 484 B |
| Rich round trip | headless Chrome against the built site | see below |

The round trip, scripted end to end on a fresh document: type a heading, bold text,
a two-item bullet list and a link in the rich editor; read the DOM (h1: 1, strong: 1,
li: 2, a: 1); switch to code; read the text; switch back; read the DOM again; reload
the page and read it a third time.

```
before switch : { h1: 1, strong: 1, li: 2, link: 1 }
code text     : "# Project notes\n\nSome **bold** text.\n\n- first item\n- second item\n\n[docs](https://example.com/noto)"
after switch  : { h1: 1, strong: 1, li: 2, link: 1 }
after reload  : { h1: 1, strong: 1, li: 2, link: 1 }
```

The confirm, same run: a document whose text starts with `#### Deep heading` asks
before the switch ("Switch to rich text? The rich editor cannot represent everything
in this text (headings deeper than level 3)..."). Cancel leaves the document in code
with its text untouched. Confirm opens the rich editor with one h3, and the text
becomes `### Deep heading`, so the two views agree from then on.

Screenshots: `noto-rich.png` (the rich document), `noto-rich-after.png` (the same
document after a reload), `noto-rich-confirm.png` (the dialog).

## Defects found by looking, and fixed

1. The toolbar's pressed state was wrong: H1 showed as active while the cursor sat
   in a paragraph. Tiptap 3 does not re-render on every transaction by default, so
   the buttons were reading the previous selection. Fixed with
   `shouldRerenderOnTransaction`, and the check now asserts the pressed button
   follows the cursor.
2. A `####` heading would have handed Tiptap a node its schema does not allow. The
   bridge is schema-agnostic on purpose, so the fit step happens at the editor edge.
3. After a confirmed conversion the code view still showed `####` while the rich
   view showed a level-3 heading. The accepted simplification now rewrites the text
   at the moment of the switch, so the two views never disagree.

## Deliberate decisions

- **Markdown is the canonical text; Tiptap JSON is the snapshot.** The document's
  text stays a string the code editor owns, which is what lets one document be
  edited as code without a second source of truth. The snapshot is what makes the
  switch back lossless; the stale flag is how the app knows the text moved on
  without it.
- **Ask, never guess.** Code to rich is the direction that can change the text, so
  it is the direction that asks. Rich to code asks nothing, because the snapshot is
  kept and the projection is exactly what the rich view already shows.
- **The rich surface stays small.** No tables, images, underline or colour in the
  rich schema yet. Adding them is a schema change with a matching bridge change, and
  the warnings exist so the app can say so instead of quietly dropping them.

## Not done in this phase, on purpose

No tables, images, attachments or paste-as-image in the rich editor. No find and
replace, no spell check, no autosave-to-cloud. Settings panels are Phase 6, search
is Phase 7, and sync is Phase 10, which is still undecided and still needs a host
decision before I start it.
