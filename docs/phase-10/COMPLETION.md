# Phase 10 - cloud synchronization

**Status: partial.** Everything that does not need a network is built and proven on
the live site. The real Supabase transport is not, because the project URL and anon
key have not arrived. `docs/phase-10/schema.sql` is ready for the project's SQL
editor and has not been run.

## What is built

**Local outbox** (`packages/storage`, main 958e5f3). Every document write also queues
an operation with a client id, entity, base revision and payload. The status bar shows
how many are waiting.

**Schema** (`docs/phase-10/schema.sql`, 168 lines). Six tables, row-level security on
all six with an owner policy per table, a private attachment bucket with storage
policies scoped to the user's folder, and three checks wrapped so they cannot break
the run: the owner sees their own row, a second user sees zero rows, and a second
user's forged insert must raise. Written, not yet run.

**Transport contract** (`packages/sync/src/transport.ts`). `push` returns accepted,
conflict or rejected per operation; `pull` takes a server-revision cursor. The client
operation id travels with each push, so a retried push is idempotent against the
unique `(user_id, client_op_id)` constraint.

**Drain engine** (`packages/sync/src/engine.ts`). Accepted rows are acked and deleted,
a conflict leaves the row failed with `conflict: server revision N`, a transport error
leaves it pending for the next drain.

**Merge** (`packages/sync/src/merge.ts`). Unknown document: added. Newer remote with
no local edits: applied. Newer remote with unsent local edits: a conflict, local text
untouched. Same text both sides: revision only. Revision at or below ours: ignored, so
a repeated pull is harmless. `resolveConflict` settles one conflict as mine, theirs, or
both (local first, other device after a horizontal rule), and returns the base
revision the next push should carry.

**Config guard** (`packages/sync/src/config.ts`). The project URL and key are read at
runtime, never compiled in. The key's own JWT payload is read: a token claiming
`service_role` is refused, and a non-https URL is refused.

**Attachment upload queue** (`packages/sync/src/attachments.ts`). `planAttachmentUploads`
enforces the 25 MB per-file cap and the 200 MB per-document budget before a byte is
read, refuses in the order given so the same list always yields the same plan, and
counts bytes already stored against the budget. `runAttachmentUploads` uploads one
file at a time, reports progress after each, records a failure and carries on, so one
bad file cannot block the rest.

**Sync panel** (File menu, `packages/ui/src/SyncPanel.tsx`). Shows local-only or
connected state, how many changes are waiting, the connect form, the conflicts with
their three choices, the document's files with their sizes and upload progress, and,
while no backend is configured, buttons that simulate a second device and an upload so
the conflict and upload paths run through the same code the server will use later.

## Live proof

`sync-panel-check.mjs` against https://mahmoud-gala-dev.github.io/noto/, exit 0:

| check | result |
| --- | --- |
| panel state with no config | `local`: "Local only. This device keeps your notes; nothing leaves it yet." |
| pending changes shown | 4 |
| a `service_role` key pasted into connect | refused with a plain message, and `localStorage` left empty |
| simulate a second device | one conflict, three choices (Keep mine, Keep theirs, Keep both) |
| picking Keep both | document ends with this device's line then the other device's line, conflict list empty, notice "Kept both, yours first." |
| console errors | none |

`upload-check.mjs`, exit 0: two files dropped into a rich document, both listed in the
panel with their sizes, "Uploading one.png (0 of 2)." while the first is in flight,
then "2 of 2 uploaded." and "Uploaded 2 file(s)."

Arabic: the same panel in RTL puts the panel on the left, mirrors every heading and
button, and keeps the URL field reading left to right. Verified live with a screenshot.

## Not done

- The real transport, and the refused-request proof that needs a real project.
- Attachment bytes are queued, planned and reported, but the port they go through is a
  stand-in: nothing is uploaded to a server yet.
- Auth beyond storing a validated config: no sign-in, no session, no token refresh.
