# Phase 15 - a picture's size and place, and handwriting faces

Checked on the deployed site (https://mahmoud-gala-dev.github.io/noto/), in
Chrome, with a picture pasted from the clipboard and with a note holding an
Arabic paragraph, a Latin paragraph and a table.

## A picture's size and place

- Hovering a picture in the plain view shows a strip on it: 25%, 50%, 75%,
  100%, and three alignment buttons (line up with the text, centre, far edge).
  The choice applies at once and the active button is tinted.
- The choice is written into the picture's own reference, in the title that
  markdown already has:

      ![shot.png](attachment:01MA1ZZV9F1202K33Y5ZKCVRA7 "w=50 align=center")

  So it travels with the text: it survives a reload, a sync and a switch of
  view, and a reference without a title is an image at its natural width, which
  is what every note written before this reads as.
- The width is a share of the text column, not of the picture's own pixels, so
  the same note looks right at any window size.
- Where the picture sits in the page is still the existing grip: drag it above
  or below the block it should follow.

Where it lives: `packages/core/src/images.ts` (`parseImageMeta`, `imageTitle`,
`imageMarkdown`, `withImageMeta`), the image branch of `packages/core/src/markdown.ts`,
`ImageWidget` in `packages/editor/src/CodeEditor.tsx`, the `image` node's
`width` and `align` attributes in `RichEditor.tsx`.

Limit: the rich view draws the size and place it is given, but the strip that
sets them lives in the plain view, which is the view the note is written in.

## Handwriting faces

Two labelled groups in the font picker, bundled as woff2 in the app, nothing
fetched at run time:

- Arabic handwriting: **Aref Ruqaa** (calligraphic Ruqaa) and **Lateef**
  (handwritten Naskh). Each ships an Arabic subset, so the letters join in the
  face itself; each stack names Amiri after it, so no Arabic is ever handed to a
  Latin-only font.
- Latin handwriting: **Caveat**, **Patrick Hand**, **Dancing Script**.

Proof the Arabic faces really draw Arabic: the same Arabic line measures 285px
in Aref Ruqaa and 247px in Lateef against 428px in Amiri, so neither is falling
back to another font for the glyphs. Every face also appears in the picker in
its own face, so the choice can be read before it is made.

Where it lives: `FONT_FAMILIES`, `FONT_STACKS` and `FONT_GROUPS` in
`packages/core/src/typography.ts`, the `@font-face` rules at the end of
`apps/web/src/fonts.css`, and the woff2 files in `apps/web/src/assets/fonts/`.

Both are SIL Open Font License faces, the same licence as the faces already
bundled.
