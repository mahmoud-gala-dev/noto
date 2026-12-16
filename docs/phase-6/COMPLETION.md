# Phase 6 completion report: backgrounds and typography, per document

Date: 16 December 2026. Scope: a document's own background and its own
typography, chosen from a panel, stored with the document, and applied to the
editor only.

## What exists now

- `packages/core/src/appearance.ts`: the whole model in one place.
  `resolveDocumentAppearance` layers the document's settings over the defaults;
  `backgroundPaint` paints a background over the theme surface by blending its
  opacity into the colour, never by setting `opacity` on the element (which would
  fade the text with the paint); `backgroundSurface` says what colour a
  background reads as, taking a gradient's midpoint; `appearanceToStyle` picks the
  text colour, measures it against that surface, and replaces a colour that fails
  the 4.5:1 minimum, reporting both ratios; `storedToAppearance` and
  `appearanceToStored` move between the model and the columns.
- `packages/core/src/typography.ts`: the font allowlist. A font is a name from
  `FONT_FAMILIES`, and `fontStack` turns it into a stack; anything outside the
  list resolves to the system stack rather than being interpolated into CSS. The
  web app bundles Cairo, Tajawal and Amiri (Arabic and Latin subsets, 340 kB total,
  SIL Open Font License) so the three named choices are real in both scripts
  offline, and offers System, Serif and Monospace as system stacks.
- `packages/ui/src/AppearancePanel.tsx`: the panel. Background: Default, the ten
  presets, a custom colour, and an opacity slider. Text: font, size, weight, line
  height, alignment, text colour with an Auto button. A warning appears when the
  chosen colour fails contrast, with the ratio it measured. Reset returns the
  document to the theme.
- `packages/storage`: `DocumentPreferences` gained `fontWeight`,
  `letterSpacingPx`, `paragraphSpacingPx` and `textAlign`, and the SQLite adapter
  now writes and reads all of them (it had been writing NULL for the last three).
  The shared conformance suite checks every one on both adapters.
- `apps/web`: the panel opens from View > Document appearance or the
  `document.appearance` command. Every control writes one field of the open
  document's preferences, debounced 250 ms, and the paint covers the document
  area, title included. Switching documents loads that document's settings;
  switching back, or reloading, restores them. The code editor follows the
  document's surface for its dark/light syntax theme.

## What I ran, and what it printed

| Check | Command | Result |
| --- | --- | --- |
| Types | `tsc --noEmit -p tsconfig.json` | clean |
| Unit tests | `vitest run` | see the count below, including 12 appearance tests and the extended preferences conformance test |
| Web build | `pnpm --filter @noto/web build` | built, fonts emitted as 12 woff2 assets |
| Panel, in headless Chrome | scripted against the built site | below |

The scripted run, on a fresh document: open the panel, pick Dark Graphite, set
Amiri at 22px semibold, then pick a text colour that cannot pass, switch to
another document, switch back, reload, and reset.

```
before       background rgba(0,0,0,0)   font Cascadia Code  14px  rgb(17,17,17)
after panel  background rgb(27,29,33)   font Amiri          22px  rgb(255,255,255)
warning      "That colour is too faint on this background (1.2:1). A readable colour is used instead."
other doc    background rgba(0,0,0,0)   font Cascadia Code  14px  rgb(17,17,17)
back         background rgb(27,29,33)   font Amiri          22px  rgb(255,255,255)
after reload background rgb(27,29,33)   font Amiri          22px  rgb(255,255,255)
after reset  background rgba(0,0,0,0)   font Cascadia Code  14px  rgb(17,17,17)
```

Zero console errors. Screenshots: `noto-appearance.png` (the panel over a dark
document), `noto-appearance-after-reload.png`, `noto-appearance-reset.png`.

## Defects found by looking, and fixed

1. The contrast warning first reported the ratio of the replacement colour
   (16.9:1) instead of the one the user picked. It now reports the picked colour's
   own ratio (1.2:1 in the run above), which is the number that explains the
   warning.
2. The paint covered the text area but left the title bar on the theme surface, so
   a dark document had a white strip above it. The paint now covers the document
   area and the title takes the document's text colour.
3. `resolveTypography` gives the *last* layer priority, which is the opposite of
   what the first draft of `resolveDocumentAppearance` assumed. The test caught it
   before the panel did.

## Deliberate decisions

- **Opacity is blended, not applied.** `opacity` on the pane would fade the text
  as well as the background, so the colour is mixed with the theme surface
  instead. The same maths runs on gradients, both stops.
- **A font is a name from a list.** This is the mitigation the architecture asked
  for: no CSS string from a document ever reaches a style object. An unknown name
  in stored data resolves to the system stack rather than breaking the document.
- **Contrast wins over taste, and says so.** A chosen colour that cannot reach
  4.5:1 is not used, and the panel says which ratio it measured. The choice is
  kept in the document, so it comes back if the background changes to something it
  can pass on.

## Not done in this phase, on purpose

Letter spacing and paragraph spacing are in the model and the storage columns but
have no control in the panel yet. Backgrounds are presets plus a solid custom
colour: the model also describes custom gradients and an image kind, and the panel
does not offer them. No per-group or global defaults yet: every document inherits
the theme unless it sets its own. Search is Phase 7, and sync is Phase 10, which
still needs a host decision before I start it.
