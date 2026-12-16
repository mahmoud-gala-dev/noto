# Phase 7, part 1: images, YouTube, links and attachments

Date: 16 December 2026. Status: **not complete**. This records what works, the
defect the check found, and what is left.

## What works, proven on a built site

- **Images.** The toolbar's image button and a paste both store the bytes as an
  attachment and insert an image node that holds the attachment id, never a blob
  URL. The node renders from an object URL resolved when the document loads, so a
  reload brings the picture back. `packages/core/src/media.ts` decides the type
  from magic bytes (PNG, JPEG, WebP, GIF) and refuses SVG and renamed files.
- **YouTube.** A pasted address is parsed, not trusted: known hosts only, an
  11-character id, and a `youtube-nocookie.com` embed inside an iframe with
  `sandbox="allow-scripts allow-same-origin allow-presentation"` and
  `referrerpolicy="strict-origin-when-cross-origin"`. A lookalike host
  (`www.youtube.com.evil.example`) is refused with a notice and no iframe.
- **Links.** `isSafeLinkHref` allows http, https, mailto and relative paths, and
  refuses `javascript:`, `data:`, `vbscript:` and `file:`. A link is opened with
  `noopener,noreferrer`; an unsafe one is refused and reported.
- **Attachments.** A new `attachments` + `attachment_bytes` pair (SQLite migration
  2, Dexie version 2) stores metadata and bytes, content-addressed by SHA-256
  computed in plain TypeScript (`packages/core/src/hash.ts`, checked against
  `node:crypto` across block boundaries). The Files and media panel lists them with
  size, inserts an image, and removes one.
- **The code view keeps references.** An image projects to
  `![name](attachment:<id>)` and a video to `[youtube](watch-url)`, so the stored
  text never contains a blob URL.

## What I ran

| Check | Result |
| --- | --- |
| `tsc --noEmit` | clean |
| `vitest run` | 112 passed in 10 files (media, hash, bridge and the attachments conformance test are new) |
| `pnpm --filter @noto/web build` | built |
| Scripted run in headless Chrome against the build | below |

```
youtube iframe  src https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&modestbranding=1
                sandbox "allow-scripts allow-same-origin allow-presentation"
lookalike host  "refused video: https://www.youtube.com.evil.example/watch?v=0Qw4w9WgXcQ", still one iframe
image           blob: url, naturalWidth 48 (the file uploaded was 48x48)
svg named .png  "That file is not a PNG, JPEG, WebP or GIF, so it was not added as an image.", still one image
code view       "Media test\n\n![noto-test.png](attachment:01M9Z2MZ9VTQMC2YNPSBA43Q6Y)"  (no blob: anywhere)
after reload    image true, video iframes 0
attachments     one row "noto-test.png 218 B"; after removing it, zero rows
console errors  none
```

Screenshots: `noto-media.png`, `noto-media-after-reload.png`, `noto-attachments.png`.

## The defect this run found

The video node does not survive the switch to code and back: the iframe renders
while the document stays in rich mode, but the markdown projection that the code
view receives does not contain the `[youtube](...)` line, and after a reload the
embed is gone while the image is still there. The bridge is tested in isolation and
produces the line, so the node is being lost before the projection runs. Two
candidate causes remain: the node is not reaching the document JSON, or the fit
step drops it on the way back in. Both are one-file fixes, and the check that
catches it is already written.

## Not done yet

- The video round trip above.
- Opening an attachment other than an image (a PDF, say) from the panel.
- The desktop store writes attachment bytes through the same interface and the IPC
  allowlist, but the desktop window has not been re-checked this phase.
- Drag and drop of files onto the editor (paste and the picker work).
