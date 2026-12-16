# Phase 7 completion report: images, YouTube, links and attachments

Date: 16 December 2026. Scope: the things a document can hold besides text, and
the checks that stop each of them becoming a way in.

## What exists now

- **Attachments in storage.** An `attachments` table plus an `attachment_bytes`
  table (SQLite migration 2, Dexie version 2), behind four port methods both
  adapters implement: add, list, read bytes, delete. Bytes are content-addressed by
  SHA-256 computed in plain TypeScript (`packages/core/src/hash.ts`) and checked
  against `node:crypto` at every block boundary in the tests. The desktop IPC
  allowlist validates the new calls, including a 25 MB ceiling.
- **Images.** The toolbar image button, a paste and a drag and drop all store the
  file and insert an image node that holds the attachment id, never a blob URL. The
  type is decided from magic bytes: PNG, JPEG, WebP and GIF only. An SVG renamed to
  `.png` is refused with a notice and nothing is written. Images are capped at 8 MB,
  other files at 25 MB.
- **YouTube.** The address is parsed, not trusted: known hosts only, an
  11-character id, no extra parameters carried into the frame. It renders from
  `youtube-nocookie.com` inside an iframe with
  `sandbox="allow-scripts allow-same-origin allow-presentation"` and
  `referrerpolicy="strict-origin-when-cross-origin"`. A lookalike host is refused.
- **Links.** `isSafeLinkHref` allows http, https, mailto and relative paths, and
  refuses `javascript:`, `data:`, `vbscript:` and `file:`. A link opens with
  `noopener,noreferrer`; a refused one reports why instead of navigating.
- **The code view holds references, not URLs.** An image projects to
  `![name](attachment:<id>)` and a video to `[youtube](watch-url)`, and both parse
  back into their nodes, so the switch between rich and code is still lossless with
  media in the document.
- **Files and media panel.** Lists a document's files with size, opens any of them
  as a download from its stored bytes, inserts an image at the cursor, and removes
  one.

## What I ran

| Check | Result |
| --- | --- |
| `tsc --noEmit` | clean |
| `vitest run` | 113 passed in 10 files (media, hash, bridge and attachments conformance are new) |
| `pnpm --filter @noto/web build` | built |
| `pnpm build:desktop` | web desktop bundle, main and preload compiled |
| Scripted run, headless Chrome | below |

```
youtube iframe   https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&modestbranding=1
                 sandbox "allow-scripts allow-same-origin allow-presentation"
lookalike host   "refused video: https://www.youtube.com.evil.example/watch?v=..." and still one iframe
image (picker)   blob url, naturalWidth 48
svg named .png   "That file is not a PNG, JPEG, WebP or GIF, so it was not added as an image."
code view        "Media test\n\n[youtube](https://www.youtube.com/watch?v=dQw4w9WgXcQ)\n\n![noto-test.png](attachment:01M9Z...)"
                 no blob: anywhere in the text
after reload     image true, video iframes 1
drag and drop    one image inserted at the drop point, naturalWidth 48
open             anchor download="dropped.png", href blob:...
panel            one row "noto-test.png 218 B", actions Open / Insert / x; zero rows after removal
console errors   none
```

Screenshots: `noto-media.png`, `noto-media-after-reload.png`, `noto-attachments.png`,
`noto-attachments-open.png`.

## The defect this phase found, and the fix

The video rendered but vanished on the way to the code view and back. The cause was
not the bridge: an inserted block atom stays selected after insertion, so the next
insert replaced it. `insertNode` now moves the text cursor past the inserted node.
The harness that caught it (exit code 7) is the one that now passes.

## Deliberate decisions

- **Bytes are stored, not linked.** A pasted image is copied into the document's own
  attachments, so a document does not break when a remote file disappears, and no
  remote host learns that the document was opened.
- **A type is never taken from the file.** The extension and the MIME header are
  hints; the magic bytes decide. SVG is not on the list at all, because an SVG is a
  document that can carry script.
- **The iframe is the only network surface, and it is sandboxed.** No `<script>`
  from content, no `srcdoc`, no `allow-top-navigation`.

## Not done in this phase, on purpose

- No image resizing, cropping or alt-text editor (alt text is the file name).
- No PDF or Office preview in the panel: a non-image attachment opens as a
  download.
- Video and audio files can be attached but not played inline.
- The desktop window has still not been re-captured under xvfb this phase; the
  bundle compiles and the renderer is the one proven here in Chrome.

## What Phase 8 starts on

Workspaces and folders: the tables have existed since Phase 0, the UI has one
implicit workspace, and the tab strip and document list have never been grouped by
folder.
