# Phase 14 - a table and a checklist draw themselves in the plain editor

Checked against the deployed site (https://mahmoud-gala-dev.github.io/noto/),
in Chrome, with his own note: the heading, the URL, the `====` line, then
`| | |` / `|---|---|` / `| | |` and two task items.

## What was wrong

The plain editor is a source view: it kept a table as the text it is, and only
the rich view turned it into a table. So a note written in the plain editor
showed pipes and dashes until the reader switched views, and the switch asked a
question first. The note in his screenshot is a plain-editor note.

## What it does now

- A table block (a header row, a divider row, then the rows under it) is drawn
  as a table: borders, a tinted header row, and a field in every cell, empty
  cells included. The column count comes from the divider row, so `| | |` over
  `|---|---|` is two empty columns, not a skipped block.
- The block draws itself as soon as the caret leaves it. Typing the last row and
  pressing Enter puts the caret on the next line, and the table appears there.
  A pause of about half a second on a finished row draws it without the Enter.
- A pasted table draws immediately: the caret steps past the block when the
  paste lands.
- A cell is editable where it is. Tab walks the cells (and adds a row past the
  last one), Enter goes down a row, and Enter on the last row hands the caret
  back to the document under the table. The block is written back once, when the
  person leaves it.
- The `</>` button on the table (on hover) puts the source back, and the source
  also comes back whenever the caret is inside the block.
- A checklist item (`- [ ] call`, `- [x] done`) draws as a checkbox with the
  text beside it, line by line: the line being typed stays source while the
  items above it are already boxes. A tick is one character in the note, so it
  survives a reload and a sync.
- Enter at the end of a task item starts the next one with the same indent and
  bullet; Enter on an empty item ends the list.
- Pressing the text of an item, like pressing a picture, puts the caret on its
  line and brings the source back.
- The context menu has "بند في قائمة مهام" for the plain view.

## Where it lives

- `packages/core/src/tables.ts`: `findTableBlocks`, `tableBlockAt`,
  `setTableCell`, `isInsideTableBlock` - the block a preview needs, as text.
- `packages/core/src/tasks.ts`: `findTaskLines`, `toggleTaskLine`,
  `nextTaskLine`.
- `packages/editor/src/CodeEditor.tsx`: `TableWidget`, `TaskWidget`, the two
  decoration fields, the paste and settle handling, and the Enter continuation.
- `packages/ui/src/styles.css`: `.noto-code-table`, `.noto-code-task`.

## Limits

- A table inside a fenced code block stays source, on purpose.
- Merged cells are not offered; every row is padded to the widest one.
- The rich view is unchanged, and a task item there reads as a bullet with the
  marker in its text. The plain view is the one that draws checkboxes.
- Line numbers skip the lines a drawn block covers, the same way a drawn image
  does.
