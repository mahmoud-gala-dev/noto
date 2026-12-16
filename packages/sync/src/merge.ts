import type { RemoteOperation } from './transport.js';

/** The local view of one document, as the pull path sees it. */
export interface LocalDocumentState {
  documentId: string;
  title: string;
  body: string;
  /** The server revision this device last saw. */
  revision: number;
  /** True when this device has edits the server has not accepted yet. */
  dirty: boolean;
}

/** One change another device pushed. */
export interface RemoteChange {
  documentId: string;
  title?: string;
  body?: string;
  serverRev: number;
  deviceId: string;
  /** A readable device name when the backend supplied one. */
  deviceName?: string;
  updatedAt: string;
}

/** Two edits that cannot both be applied without a person choosing. */
export interface MergeConflict {
  documentId: string;
  title: string;
  localBody: string;
  remoteBody: string;
  localRev: number;
  remoteRev: number;
  deviceId: string;
  updatedAt: string;
}

export interface MergeResult {
  /** Documents the pull path changed, ready to write to the local store. */
  applied: LocalDocumentState[];
  conflicts: MergeConflict[];
}

/** Turn pulled operations into changes the merge can reason about. */
export function toRemoteChanges(operations: RemoteOperation[]): RemoteChange[] {
  const byDocument = new Map<string, RemoteChange>();
  for (const operation of operations) {
    const current = byDocument.get(operation.entityId);
    const next: RemoteChange = current ?? {
      documentId: operation.entityId,
      serverRev: 0,
      deviceId: operation.deviceId,
      updatedAt: new Date(operation.createdAt).toISOString(),
    };
    const payload = (operation.payload ?? {}) as { text?: unknown; body?: unknown; title?: unknown };
    const body = typeof payload.text === 'string' ? payload.text : payload.body;
    if (operation.entity === 'document_body' && typeof body === 'string') {
      next.body = body;
    }
    if (operation.entity === 'document' && typeof payload.title === 'string') {
      next.title = payload.title;
    }
    next.serverRev = Math.max(next.serverRev, operation.serverRev ?? 0);
    next.deviceId = operation.deviceId;
    if (operation.deviceName) next.deviceName = operation.deviceName;
    next.updatedAt = new Date(operation.createdAt).toISOString();
    byDocument.set(operation.entityId, next);
  }
  return [...byDocument.values()];
}

/**
 * Apply what another device wrote.
 *
 * A document this device has not touched takes the remote text and the new
 * revision. A document with unsent local edits is never overwritten: it comes
 * back as a conflict for the person to settle. A change at or below the
 * revision we already hold is ignored, which is what makes a repeated pull
 * harmless.
 */
export function mergeRemote(local: LocalDocumentState[], changes: RemoteChange[]): MergeResult {
  const applied: LocalDocumentState[] = [];
  const conflicts: MergeConflict[] = [];
  const byId = new Map(local.map((document) => [document.documentId, document]));

  for (const change of changes) {
    const current = byId.get(change.documentId);
    if (!current) {
      if (typeof change.body !== 'string') continue;
      applied.push({
        documentId: change.documentId,
        title: change.title ?? '',
        body: change.body,
        revision: change.serverRev,
        dirty: false,
      });
      continue;
    }
    if (change.serverRev <= current.revision) continue;

    const nextBody = typeof change.body === 'string' ? change.body : current.body;
    const nextTitle = change.title ?? current.title;

    if (!current.dirty) {
      applied.push({ ...current, title: nextTitle, body: nextBody, revision: change.serverRev });
      continue;
    }
    if (nextBody === current.body) {
      // Same text, so only the revision moves; nothing for a person to decide.
      applied.push({ ...current, title: nextTitle, revision: change.serverRev });
      continue;
    }
    conflicts.push({
      documentId: change.documentId,
      title: current.title,
      localBody: current.body,
      remoteBody: nextBody,
      localRev: current.revision,
      remoteRev: change.serverRev,
      deviceId: change.deviceName ?? change.deviceId,
      updatedAt: change.updatedAt,
    });
  }

  return { applied, conflicts };
}

export type ConflictChoice = 'mine' | 'theirs' | 'both';

export interface ConflictResolution {
  /** The text the document should hold after the choice. */
  body: string;
  /** Whether this device still has to push its own version. */
  keepLocal: boolean;
  /** The revision to treat as the base of the next push. */
  baseRev: number;
}

/**
 * Settle one conflict.
 *
 * Keeping both puts this device's text first and the other device's text after
 * a horizontal rule, so the reader sees what they were writing and what arrived
 * without either being lost. Choosing the other device's text does not keep a
 * local copy, which is what makes it a real choice rather than a merge.
 */
export function resolveConflict(conflict: MergeConflict, choice: ConflictChoice): ConflictResolution {
  if (choice === 'mine') {
    return { body: conflict.localBody, keepLocal: true, baseRev: conflict.remoteRev };
  }
  if (choice === 'theirs') {
    return { body: conflict.remoteBody, keepLocal: false, baseRev: conflict.remoteRev };
  }
  return {
    body: `${conflict.localBody}\n\n---\n\n${conflict.remoteBody}`,
    keepLocal: true,
    baseRev: conflict.remoteRev,
  };
}

/**
 * Whether this device still owes the server a write for a document.
 *
 * A tab that has been autosaved looks clean, but its text has not been accepted
 * by the server yet, so treating it as clean would let an incoming change
 * overwrite words the user just typed. The outbox is the honest answer.
 */
export function hasUnsyncedChanges(
  operations: { entityId: string; status: string }[],
  documentId: string,
): boolean {
  return operations.some(
    (operation) =>
      operation.entityId === documentId &&
      (operation.status === 'pending' || operation.status === 'sent' || operation.status === 'failed'),
  );
}
