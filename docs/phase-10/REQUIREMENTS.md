# Phase 10 before any code: what cloud sync needs

Date: 16 December 2026. This is a decision document, not an implementation. Sync
is the one phase where a wrong default is expensive to undo, and the owner asked to
be told what it needs rather than have a host picked for him.

## What already exists to build on

- **A store that works alone.** `StorePort` with two real adapters (SQLite on
  desktop, IndexedDB on web), the same conformance suite against both, and a
  revision guard on every save (`saveBody(..., expectedRev)` throws
  `RevConflictError`). Sync can be an adapter beside these, not a replacement.
- **Tombstones.** Workspaces, folders and documents carry `deleted_at` and are
  soft-deleted, so a deletion can be told apart from an absence when it reaches
  another device.
- **A crash net.** The edit journal from Phase 9 means an unsynced edit survives a
  process death; sync failures never cost text.
- **Tables designed but not created.** The Phase 0 schema already describes
  `sync_devices` and `sync_operations` (device id, entity, entity id, op, base_rev,
  payload, status pending/sent/acked/failed, error). Nothing in the local database
  has to change to add them; they are two new tables.
- **Nothing network-shaped yet.** There is no HTTP client, no auth, no server code
  in the repository. `packages/sync` exists as a port and a local outbox.

## The decision: where the server runs, and on whose account

| Option | What it costs | What it locks in | Time to first sync |
| --- | --- | --- | --- |
| **A. Supabase** (hosted Postgres + auth + object storage) | free tier covers one user; about $25/month if it grows | a vendor account, their auth model, their storage API | shortest: auth, RLS and blob storage come with it |
| **B. Own server** (Node + Fastify + Postgres on a small VPS, as the architecture sketches) | about $6-12/month plus your own backups and TLS renewal | nothing but the VPS; you own the data and the code | longest: auth, TLS, backups, deploys are all ours |
| **C. Cloudflare Workers + D1/R2** | free tier is generous; about $5/month past it | their SQL dialect and runtime limits | short, but the Postgres design in the architecture does not transfer |
| **D. No server: encrypted file sync through a drive you already own** (GitHub private repo, WebDAV, iCloud Drive) | $0 | the drive's API and its file-level conflicts; the web app cannot reach most of them | short for desktop, poor for web and for two devices editing at once |
| **E. Defer** | $0 now | nothing | local-only stays the product until you decide |

**Recommendation: A, with the port kept honest.** One person, two devices, a web
app that has to work offline anyway. Supabase gives Postgres with row-level
security, email auth and blob storage without me running a server, and the
`SyncTransport` port means the backend can be swapped for B later without touching
the app. If you would rather not have a vendor account at all, B is the honest
alternative and I would budget a day for the ops.

The question I need answered: **which of these, and on which account** (your
Supabase account, your VPS, or neither yet). Second, smaller: **do attachment bytes
sync too, or only their metadata?** Bytes are the bulk of the traffic; metadata-only
means a document synced to a second device shows a missing-image placeholder.

## What sync will do, once the host is chosen

- **Push.** Every local mutation appends to `sync_operations` in the same
  transaction as the mutation itself, so the queue can never disagree with the
  database. A worker drains it: pending → sent → acked, or failed with the error.
- **Pull.** A cursor per device; the server returns operations after it. Applied
  locally inside a transaction, with the same Zod schemas that guard imports.
- **Conflicts.** The revision guard already exists: a body is saved against an
  expected revision. A push whose `base_rev` is behind the server's is rejected and
  comes back as a conflict, and the UI offers both texts side by side. Nothing is
  overwritten silently, and preferences (theme, language) are the only last-writer-
  wins values.
- **Offline.** Sync is a queue, not a dependency: with the network down, writing
  continues, the queue grows, and the status bar says how many operations are
  waiting. No spinner blocks the editor.

## What would leave the device

Documents (title, body text, rich snapshot, format, folder, workspace), document
preferences (background, typography), tab groups, open tabs, and - only if approved
above - attachment bytes. **Not** the edit journal, not the recovery state, not
anything from another workspace unless the whole workspace is synced, and no usage
telemetry of any kind.

## Auth and device model

Email and password, Argon2id where we own the hashing (option B) or the provider's
auth (A and C), short-lived access tokens with rotating refresh tokens, one row per
device in `sync_devices`, and per-user row scoping in the database so a stolen token
reaches one account and nothing else. No document content in logs.

## Rollback and exit

- Sync is off by default; a build without a configured backend is the product as it
  is today.
- Turning sync off leaves the local database untouched and stops the queue.
- Signing out clears tokens and the cursor, not the documents.
- Leaving the host means exporting from it; the local database is always the
  complete copy, which is what makes the exit cheap.

## What this phase does not include

Real-time collaboration, sharing between accounts, or a web-only account that has no
local database. Sync is for the same person's devices.

## Suggested order once the host is chosen

1. `sync_devices` + `sync_operations` tables and the outbox, with conformance tests
   and no network at all (the queue must be provably correct first).
2. A `SyncTransport` implementation against the chosen host: push, pull, cursor.
3. Conflict detection and the side-by-side UI, proven by making two devices edit the
   same document offline and showing both texts survive.
4. Attachment bytes, if approved.
5. Auth screens in both languages, with the device list.
