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

## What is not done

- The real transport: blocked on the Supabase project URL and anon key.
- The pull/apply path, the conflict resolution UI, the auth screens.
