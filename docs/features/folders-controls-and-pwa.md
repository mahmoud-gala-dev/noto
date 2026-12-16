# Folders, quick controls, shortcuts and the installed app

The batch after the text-zoom work: a folder sidebar, font controls within reach,
shortcuts that work on any keyboard layout, a richer context menu, screenshots
inside a document, and a PWA that installs and updates.

## Folders are the navigation

`packages/ui/src/Sidebar.tsx` renders the library as a tree beside the editor: a
group is a folder with a folder icon, a document is a txt file with a page icon.
Clicking a folder opens it and lists the files inside; clicking a file opens it
in a tab. Each folder row has a `+` that creates a document inside it, and the
footer creates folders and loose documents. The header's hamburger button shows
or hides the panel, and that choice is remembered per device
(`localStorage.noto.sidebar`).

The tab strip is now a flat list of open documents: grouping belongs to the
folder tree, so the old group pills are gone.

## Quick controls

`packages/ui/src/QuickControls.tsx` is the `Aa` popover at the end of the status
bar (or `Alt` + `A`): body, heading and code faces, size, line height, text zoom,
direction and theme. The full Appearance panel still exists for colour and
background work.

## Shortcuts

`packages/core/src/shortcuts.ts` is one table, matched on the physical key
(`event.code`), so an Arabic keyboard layout produces the same shortcuts as an
English one. Every shortcut also has an Alt form, because a browser takes
Ctrl+T, Ctrl+W and Ctrl+Tab before the page sees them. The listener is registered
in the capture phase so an editor cannot swallow a shortcut. Help, Keyboard
shortcuts lists them in both languages.

| Keys | Action |
| --- | --- |
| Alt+T / Ctrl+T | New document |
| Alt+W / Ctrl+W | Close document |
| Alt+Shift+T / Ctrl+Shift+T | Reopen closed document |
| Alt+S / Ctrl+S | Save now |
| Alt+1…9 / Ctrl+1…9 | Switch document |
| Alt+Tab | Next or previous document |
| Alt+B | Show or hide folders |
| Ctrl+= / Ctrl+- / Ctrl+0 | Bigger, smaller, reset text |
| Alt+A | Text and layout controls |
| Alt+R | Flip direction |

## Context menu

Right-clicking the editor now offers document appearance, editor type, select
all, copy, cut, paste, paste image from clipboard, undo, redo, copy as Markdown,
bigger and smaller text, text and layout, flip direction and the folder panel.

## Screenshots

Paste a screenshot with `Ctrl+V`, drop an image file on the editor, or press the
screenshot button in the rich toolbar (which reads the clipboard image). Once it
is in the document, the grip in its corner moves it: drag with the pointer and
the block is reordered as a transaction (delete where it was, insert where it
lands). The native drag of a node view was unreliable and could duplicate the
image, so the grip does the move explicitly.

## The installed app

- `apps/web/src/pwa.ts` keeps `beforeinstallprompt`, so Help, Install app is
  enabled exactly when the browser considers the app installable, and an
  `appinstalled` event hides it again.
- A deploy installs a new service worker; the open page shows a "new version is
  ready" bar with a Reload button instead of swapping the bundle mid-sentence.
- The manifest carries `display: standalone`, `display_override`, four icons
  (including a maskable one), a scope, an id and a shortcut.
- Offline: the worker precaches every emitted asset (32 entries, 25 of them
  fonts) and the app opens with the network off.

## Named limits

- Text zoom scales the document text; the chrome keeps its own size.
- The caret stays in view when the text size changes in the code editor
  (measured); the rich editor uses the same scroll-into-view call but that was
  not measured separately.
- Document appearance, including the three faces, is per device: it is not part
  of cloud sync.
- The install prompt itself is browser UI; the app can only offer the button.
- Dragging is done with the grip, not by dragging the image body.
