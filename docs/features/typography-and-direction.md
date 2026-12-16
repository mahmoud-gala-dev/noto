# Text zoom, font library, and direction

Three settings the owner asked for on 16 December 2026: easy text zoom from the
keyboard, many Arabic and English faces, and easy RTL control.

## Text zoom

- `Ctrl`/`Cmd` with `+` (or `=`), `-`, and `0` work anywhere in the app, including
  inside the editor, the code editor and the panels.
- Range 70% to 240% in 10% steps; `Ctrl` + `0` returns to 100%.
- The value is stored in `localStorage` under `noto.text-zoom`, so it is per
  device, not per document and not synced.
- Where it is visible: the status bar shows `− 100% +` on the right, each button's
  tooltip names its shortcut, and the View menu carries "Bigger text
  (Ctrl and +)", "Smaller text (Ctrl and -)" and "Reset text size (Ctrl and 0)".
- It multiplies the document's own size (`--noto-doc-size`), so the rich text, the
  code editor, headings (now em-based) and code blocks all follow.

Limit: the app chrome (menus, tab strip, panels, status bar) keeps its own size.
Only the document text zooms.

## Font library

Eight bundled faces, self-hosted as `woff2` in `apps/web/src/assets/fonts` and
declared in `apps/web/src/fonts.css` with their unicode ranges. Nothing is
fetched from a font CDN at runtime, so the service worker precaches all 25 font
files and the picker still works offline.

| Group | Faces |
| --- | --- |
| Arabic | Cairo, Tajawal, Amiri, Noto Naskh Arabic, Reem Kufi |
| Latin | Inter, Lora, Serif (system Georgia stack) |
| Code | JetBrains Mono, Monospace (system stack) |
| System | System |

- The Appearance panel has three pickers: Font (body), Headings font, Code font.
  Each is grouped and each option is drawn in its own typeface.
- The body family lives in the document preferences columns; the heading and code
  families have no column of their own and travel in the preferences JSON
  (`customJson`), allowlisted exactly like every other family name.

Limits: document appearance is not part of cloud sync, so the three faces are
local to the device that set them. The bundled payload is 619 KB of `woff2`.

## Direction

- A `RTL`/`LTR` button in the status bar flips the direction without a reload; the
  View menu also offers "follow language", "left to right" and "right to left".
- The override is stored in `localStorage` under `noto.text-direction` (`auto`,
  `ltr`, `rtl`). `auto` keeps the language rule, so Arabic gives RTL and English
  gives LTR.
- It sets `document.documentElement.dir`, so the header, menus, tab strip, panels,
  editor, code editor and status bar all mirror. The layout uses logical CSS
  properties, so nothing else had to change.
