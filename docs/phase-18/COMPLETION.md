# Phase 18 - the text inside uploaded files is searchable

Checked on the deployed site (https://mahmoud-gala-dev.github.io/noto/), in
Chrome, with a two-page PDF that has a text layer and a PNG of a typed invoice.

## What it does

- Dropping a file in stores it exactly as before: it is in the note at once.
  Reading its text is a second job that starts on its own, so an upload never
  waits for a PDF to be parsed or a picture to be recognised.
- The files panel says where each file stands: `Reading the text…` while the
  job runs, `Text ready to search` when it is done, `No text in this file` for a
  file that has none, `The text could not be read` when it fails.
- The search (`Ctrl+Shift+F`) now covers notes **and** the text of every file. A
  hit in a file shows a `File` badge, the file's name, the note it belongs to and
  the words around the hit, with the hit marked.
- Picking that result opens the note and the file's text, scrolled to the hit
  and with it marked, beside a button that opens the file itself.
- A read that never answers gives up after 150 seconds and marks the file as
  unreadable instead of leaving it busy for ever.

## How the text is read, in the browser only

- **PDF**: `pdfjs-dist`, a lazy chunk (309 KB), reads each page's text layer.
- **A PDF with no text layer** (a scan) is drawn to a canvas per page, up to 20
  pages, and each page is recognised like a picture.
- **Pictures**: `tesseract.js` with the `ara` and `eng` fast models. The worker,
  the wasm core and both language files are the app's own copies in
  `apps/web/public/ocr` and `apps/web/public/tessdata`, served from the same
  origin: no key, no server, no CDN.
- **Plain text** (`.txt`, `.md`, `.csv`, `.json`, and anything `text/*`) is
  decoded directly, with a control-character check so a binary file that claims
  to be text is refused.
- Nothing is fetched at search time. The recogniser's chunks are left out of the
  service worker's precache, so installing the app offline does not download
  them.
- The page's CSP gained `worker-src 'self' blob:` for the recogniser's worker and
  `'wasm-unsafe-eval'` in `script-src` for the wasm core. Both are what the
  libraries need to run at all; neither allows a remote script.

## Where the text is kept

One preference record, `fileTextIndex`, keyed by attachment id: state, text,
kind, page count and whether it was recognised from a picture. It survives a
reload and a sync of the settings, and it needs no schema migration in either
storage backend.

Where it lives: `apps/web/src/extract.ts`, `apps/web/src/ocr.ts`,
`apps/web/src/file-index.ts`, `packages/ui/src/FileTextView.tsx`, and the
wiring in `apps/web/src/App.tsx`.

## Limits

- The language models are the "fast" ones: good enough to find a word in a
  screenshot, not a transcription tool. Arabic OCR is weaker than English.
- A scanned PDF is recognised page by page up to 20 pages.
- A file already uploaded before this shipped is read the first time a search
  opens, in the background; its hits appear on the next search.
