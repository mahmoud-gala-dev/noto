# Phase 13 - screenshots on paste, and tables in a note

Everything below was checked against the deployed site
(https://mahmoud-gala-dev.github.io/noto/), in Chrome, with a real image on the
browser's own clipboard and a real Ctrl+V keypress.

## Why the paste did nothing

The rich editor had a paste handler, the code view had none, and the toolbar
button read the clipboard with `navigator.clipboard.read()`, which needs a
permission the app never had. New notes open in the code view, so the common
case - take a screenshot, press Ctrl+V - reached no handler at all, and the one
path that existed depended on which element happened to have focus.

## What it does now

**One clipboard entry point.** A window-level `paste` listener (capture phase)
reads the image out of the event itself, which is what Chrome hands over for a
screenshot, so no clipboard permission is involved. The same listener covers
`drop` and `dragover` on the editor surface. When an image arrives it is
stopped there and inserted into whichever editor is open.

**Both views.** The rich view gets an image node, as before. The code view gets
the markdown reference on its own lines - `![name](attachment:ID)` - which is
the same shape the bridge already reads, so switching views keeps the picture.
The code view now draws that reference as the picture itself until the caret
enters its line, and pressing the picture puts the caret back on the source, so
it is edited or removed the way any other line is. `insertBlock` and
`applyText` are the only ways the app changes the code view's text, so the
document, the caret and the saved text always move in one edit.

**Bytes live with the note.** `attachFile` already stored the image in the
store (SQLite on the desktop, IndexedDB in the browser) and the document only
ever holds the id. A reload re-reads the bytes and redraws the picture; the
decorations are rebuilt when the resolved URL lands, not on the next keystroke.

**Tables.** `@tiptap/extension-table` is in the rich schema (table, row, header
cell, cell), and the markdown bridge reads and writes GFM tables, so a table is
the same thing in both views. The right-click menu carries:

- `إدراج جدول` with presets (2×2, 3×3, 4×4, 2×4, 4×2) and `مقاس الجدول…` for a
  row and column count of your own;
- `إضافة صف فوق`, `إضافة صف تحت`, `حذف الصف ده`;
- `إضافة عمود قبل`, `إضافة عمود بعد`, `حذف العمود ده`;
- `حذف الجدول`.

The row and column actions are enabled only when the caret is inside a table,
and disabled with the reason `حط المؤشر جوه جدول الأول.` otherwise. A
right-click now moves the caret to the point clicked in both editors, so those
actions apply where the pointer is rather than where the caret was left.

In the code view a table is text, so the actions are pure edits of the
markdown around the caret (`packages/core/src/tables.ts`): the same file is
read by the rich view. Dropping the last column, or deleting every row, removes
the table rather than leaving an invalid one.

## Proof

`run.mjs` (local build, 19 checks, all passing) and `live.mjs` (deployed site, 7
checks, all passing) drive Chrome under Xvfb. The paste is a real one: the test
records the `paste` event and asserts the browser delivered a file item of type
`image/png`, then asserts the picture is drawn, that the note holds the
reference, that it survives a reload, that pressing it brings the source back,
and that deleting the line removes it. Both scripts check the table presets, the
custom-size dialog, the row and column actions in both views, and that the
filled table and its Arabic text are still there after a reload.

Unit tests: `packages/core/test/tables.test.ts` (15) and the table cases added
to `packages/core/test/markdown.test.ts`. `pnpm test` is 211 tests, `pnpm
typecheck` is clean.

## Limits

- The code view shows a table as its markdown source; editing cells happens in
  the rich view. The row and column actions work in both.
- A table cell holds text and inline marks, not images or lists: the bridge
  keeps cell content as a paragraph.
- Merged cells are not offered; the schema supports them, the menu does not.
