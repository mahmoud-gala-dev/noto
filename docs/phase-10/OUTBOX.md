# Phase 10, step 1: the local outbox (no server needed)

Date: 16 December 2026. Phase 10 is blocked on the host decision recorded in
REQUIREMENTS.md. This is the part of it that needs no host: the queue that every
change lands in, proven correct before any network code exists.

## What exists now

- **Tables.** `sync_devices` and `sync_operations`, exactly as the Phase 0 schema
  describes them (entity, entity id, op, base_rev, payload, status
  pending/sent/acked/failed, error, created_at), with the partial index on pending
  and failed rows. SQLite migration 3; Dexie version 5.
- **A device row per install.** The store registers "This device" during `init()` -
  platform `windows` on SQLite, `web` on Dexie - and every queued operation carries
  its id.
- **Enqueue on mutation.** `createDocument`, `saveBody`, `renameDocument`,
  `setDocumentFolder`, `setDocumentPreferences`, `createWorkspace`, `createFolder`,
  `deleteFolder`, `addAttachment` and `deleteAttachment` each append an operation.
  On SQLite the body operation is written inside the save's transaction and only
  after the revision check passes, so a rejected save leaves no phantom entry.
- **The queue's own API.** `ensureSyncDevice`, `enqueueSyncOperation`,
  `listSyncOperations(status?)`, `markSyncOperation(id, status, error?)` and
  `countPendingSyncOperations()`, on the port, both adapters, and the desktop IPC
  allowlist.
- **Visible depth.** The status bar shows "N waiting to sync" when the queue is not
  empty, next to the existing "Local only". Nothing blocks: writing continues.

## What I ran

| Check | Result |
| --- | --- |
| `tsc --noEmit` | clean |
| `vitest run` | 119 passed in 10 files, including a new outbox conformance test that runs against both adapters |
| `pnpm --filter @noto/web build` | built |
| Browser run against the build | below |

The conformance test asserts the queue records a `document` upsert for a new
document, a `document_body` upsert carrying `baseRev = 1` for the first save, that a
save rejected by the revision guard adds nothing, that marking a row `acked` lowers
the pending count, and that a row marked `failed` keeps its error text.

The browser run, typing in a fresh document and reading the queue straight out of
IndexedDB:

```
after the first save    status bar "5 waiting to sync"
after the second save   status bar "6 waiting to sync"
operations   workspace upsert, document upsert, document_body upsert baseRev 1,
             document upsert, document_body upsert baseRev 1, document_body upsert baseRev 2
device       "This device", platform web
statuses     all pending
console errors   none
```

Screenshot: `noto-outbox.png`.

## Deliberate decisions

- **The queue is written with the change, not after it.** The body path is the one
  that matters: the operation row is written inside the same SQLite transaction as
  the body, so a crash cannot leave a saved body that the queue never heard about.
  The other mutations append immediately after their write.
- **Nothing drains yet.** Rows stay `pending` until there is a transport. That is
  deliberate: the queue is provable on its own, and a fake drainer would hide what is
  missing.
- **The count is honest, not pretty.** It says how much is waiting; it does not
  pretend to be synced or offer a retry with nothing to retry against.

## What is still blocked

The host and account decision (REQUIREMENTS.md). With it, the remaining work is the
transport (push/pull/cursor), the conflict UI, attachment bytes if approved, and the
auth screens.
