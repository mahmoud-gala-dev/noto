# Phase 9 completion report: storage, autosave and recovery

Date: 16 December 2026. Scope: what happens to a document between two saves, and
what happens when a save cannot happen at all.

## What exists now

- **An edit journal.** Every keystroke writes the document's current text to a
  journal within 120 ms, before the 600 ms save debounce can fire. A successful
  save clears the document's journal rows. The table is the one Phase 0 designed:
  `edit_journal(document_id, seq, body_text, body_rich_json, format, created_at)`,
  append-only, read back as the newest row per document. No migration was needed
  for SQLite; Dexie gained a version for the same table.
- **Recovery on boot.** When a workspace opens, the journal is compared with the
  saved bodies. Anything that never reached a save raises a banner - "Unsaved
  changes from a previous session" - with Restore and Discard. Restore writes the
  journalled text through the normal save path (so the revision still guards it)
  and opens the recovered document, so the user sees what came back. Discard clears
  the journal and keeps the saved version.
- **A save state that can fail.** `SaveState` gained `error`. A failed write shows
  "Not saved" in the header with the tab's dirty mark still on, a notice that says
  the text is still there and the next save will retry, and never the word saved.
  When storage comes back, the next edit saves and the state returns to "Saved".
- Both languages and RTL for the banner, the notice and the status label.

## What I ran, and what it printed

| Check | Result |
| --- | --- |
| `tsc --noEmit` | clean |
| `vitest run` | 116 passed in 10 files (the journal conformance test runs against both adapters) |
| `pnpm --filter @noto/web build` | built |
| SQLite, killed mid-write | below |
| Browser, killed mid-edit | below |
| A failing store | below |

**1. SQLite, killed with SIGKILL after the journal write.** A child process built
from the real adapter opens a database, creates a document, writes a journal entry,
prints READY and then waits. The parent kills it with SIGKILL (no close, no flush,
no unload handler), then a second process opens the same file:

```
pids: 2111
 2111 Killed
remaining: 0
reopen: {"journal":["this text was typed and never saved"],"documents":["Crash test"]}
```

**2. Browser, killed before the save debounce.** Chrome loads the app with a
persistent profile, types a first line and lets it save, types a second line, and
the browser process is SIGKILLed 260 ms later - after the journal write, before the
save. Reopening the same profile:

```
before the kill   "saved line\ntyped but the process dies now"
banner            count 1, "Unsaved changes from a previous session ... Restore / Discard"
before Restore    the welcome document is on screen
after Restore     "saved line\ntyped but the process dies now"
banner after      gone
after a reload    the recovered text is still there, no banner
```

**3. A store that refuses to write.** With `IDBObjectStore.put` and `.add` throwing
`QuotaExceededError` - the shape a full disk or a revoked quota takes - typing gives:

```
status before  "Saved"
status after   "Not saved"   (class noto-save noto-save-error)
notice         "Could not save to storage. Your text is still here and the next save will try again."
editor         "first line more text that cannot be saved"   (nothing lost)
after restoring storage and typing one more character: "Saved"
```

Screenshots: `noto-recovery.png`, `noto-recovery-restored.png`,
`noto-save-failed.png`.

## Defects found by looking, and fixed

1. Restore first worked silently: it saved the journalled text but left the user on
   whatever document was open, so the screen did not change. It now opens the
   recovered document.
2. The journal's first draft was a single row per document with a `rev` column.
   The Phase 0 schema had already defined an append-only journal, so the create was
   a no-op and the write failed with "no column named rev". The adapter now uses
   the table as designed instead of inventing a second shape.

## Deliberate decisions

- **The journal is written before the save, not instead of it.** It is a crash
  net, not the storage format: the body table stays the source of truth and the
  revision guard still applies to everything that reaches it.
- **Recovery asks.** Nothing is overwritten on boot; the user chooses restore or
  discard, and the saved version is the default that survives a discard.
- **A failed save is visible, not retried silently forever.** The status says
  "Not saved", the tab stays dirty, and the next edit is the retry.

## Not done in this phase, on purpose

- No search yet. It was on my list for this phase; the owner's plan has Phase 9 as
  storage, so search is not in it and I have left it out rather than swap a phase.
- No backup/export, no quota management, no automatic pruning of old journal rows.
- The browser crash test kills Chrome, not the Electron app; the SQLite durability
  proof is at the storage layer, and the desktop window still has not been captured
  under xvfb.

## What Phase 10 starts on

Cloud sync. It needs a decision before any code: which host and account the sync
server runs on, and whether the transport is a hosted Postgres+API as the
architecture describes or something simpler. That is a question for the owner, not
a choice I make.
