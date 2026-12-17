# Phase 16 - the right-click menu is four short groups

Checked on the deployed site (https://mahmoud-gala-dev.github.io/noto/), in
Chrome, with a note holding a line of text and a drawn table.

## What was wrong

Every editor command was registered in one scope, and the menu drew the scope.
So the right-click menu was one flat list of about twenty-five items, and the
five table sizes appeared twice: once inside "Insert a table" and once again at
the top level, because a preset is a command of its own.

## What it does now

The top level is five items:

- **Editing and clipboard** - Select all, Copy, Cut, Paste, Paste image from
  clipboard, Undo, Redo, Copy as Markdown
- **Table** - Insert a table..., the five sizes, Table size..., Add a row above
  and below, Delete this row, Add a column before and after, Delete this column,
  Delete the table
- **Text and layout** - Document appearance, Bigger text, Smaller text, Text and
  layout, Flip direction
- **View and panels** - Rich text or code, Folders
- **Checklist item** - one action, so it stays at the top

Nothing was dropped: every command that was in the menu before is in one of
these lists, and a command can only appear once.

A command now names the item it belongs under (`group: 'editor.menu.table'`),
and `CommandRegistry.menu()` draws grouped commands as children of that item
instead of at the top. `resolve()` still computes `disabled` and
`disabledReason` per command, so a state that was disabled before is disabled
in the same conditions inside the submenu: Copy and Cut with no selection, and
the seven row and column actions whenever the caret is not inside a table.

One thing the drawing needed: pressing the right button on a drawn table or
picture now puts the caret into the block before the menu opens. Without that,
the table actions were disabled for a table the person had just clicked, because
the caret could not be inside a block the editor was drawing.

Where it lives: `group` on `CommandDefinition` (`packages/core/src/commands.ts`),
`CommandRegistry.menu()` (`packages/core/src/registry.ts`), the registrations in
`apps/web/src/App.tsx`, and the `mousedown` handler of `TableWidget` and the
image widget in `packages/editor/src/CodeEditor.tsx`.
