/**
 * The versions a note keeps behind it.
 *
 * A snapshot is the note's text and the moment it was taken, kept apart from the
 * note itself so a version never grows the document record. They are capped at
 * the newest fifty, and two in a row with the same text are one: the list is a
 * history of changes, not of the clock.
 */

export const SNAPSHOT_LIMIT = 50;

/** How often a note that stays open gets a new version, in milliseconds. */
export const SNAPSHOT_EVERY_MS = 10 * 60 * 1000;

export interface Snapshot {
  at: number;
  text: string;
}

/** Where one note's versions live in the store. */
export const snapshotKey = (documentId: string): string => `snapshots:${documentId}`;

/** The list with one more version on top, newest first, capped and de-duplicated. */
export function pushSnapshot(list: readonly Snapshot[], entry: Snapshot, limit = SNAPSHOT_LIMIT): Snapshot[] {
  const newest = list[0];
  if (newest && newest.text === entry.text) return [...list];
  return [entry, ...list].slice(0, limit);
}

/** The text a restore would bring back, or null when the snapshot is gone. */
export function snapshotText(list: readonly Snapshot[], at: number): string | null {
  const found = list.find((snapshot) => snapshot.at === at);
  return found ? found.text : null;
}

/** A short line for the panel: how much the version holds. */
export function snapshotSize(text: string): number {
  return text.length;
}
