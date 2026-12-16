# Phase 10 - sync core

The sync layer is a library (`@noto/sync`) plus one SQL file. Nothing here talks to
Supabase yet: the transport is an interface with an in-memory implementation, so the
queue, the conflict rule and the drain loop are testable without a network.

## The transport contract

`SyncTransport` has two methods:

- `push(deviceId, operations)` returns a `PushResult` per operation: `accepted` with the
  new `serverRev`, `conflict` with the `serverRev` the server holds, or `rejected` with a
  reason.
- `pull(deviceId, sinceServerRev)` returns the operations written by other devices after
  that cursor.

`toRemoteOperation` converts an outbox row into a `RemoteOperation`. The `client_op_id`
travels with it, which is what makes a retried push idempotent: the unique
`(user_id, client_op_id)` constraint on `noto_operations` drops the duplicate.

## The conflict rule

Only the document body carries a revision. A title, folder or preference change is
metadata and the newest one wins. The text is what must never be overwritten blindly, so
an upsert whose `baseRev` is behind the stored `server_rev` comes back as a conflict
instead of clobbering the other device's words.

Revisions are keyed by `entity:entityId`, not `entityId` alone, so a body write and a
metadata write for the same document cannot collide.

## The drain loop

`SyncEngine.drain()` walks the outbox oldest first and, for each row:

| server answer | outbox row becomes | notes |
| --- | --- | --- |
| accepted | `acked` | the row is deleted after acknowledgement |
| conflict | `failed` | `last_error` is `conflict: server revision N`, the row stays for the conflict UI |
| rejected | `failed` | the error text is kept |
| transport throws | left pending | `attempts` increments, the row is retried next drain |

A conflict is never silently dropped and never retried in a loop.

## Attachment budget

`MAX_ATTACHMENT_BYTES` caps a single file at 25 MB. `MAX_TOTAL_ATTACHMENT_BYTES` caps a
document at 200 MB, enforced by `fitsBudget` before the bytes are read, and the Files and
media panel shows `x of 200.0 MB used` from the stored attachment sizes.

## The pull and merge path

`mergeRemote` takes what this device holds and what another device pushed, and
returns the documents to write plus the ones a person has to settle:

| case | outcome |
| --- | --- |
| document unknown here | added with the remote text and revision |
| remote revision newer, no local edits | remote text applied, revision moves |
| remote revision newer, local edits pending | **conflict**, local text untouched |
| same text on both sides | revision moves, nothing to decide |
| remote revision at or below ours | ignored, so a repeated pull is harmless |

`resolveConflict` settles one conflict with three choices: `mine` keeps this
device's text, `theirs` takes the other device's, `both` keeps this device's text
first and the other device's after a horizontal rule. Every choice returns the
base revision the next push should carry.

## What is not done

- The real transport: blocked on the Supabase project URL and anon key.
- The conflict UI, the auth screens, the attachment upload queue.
