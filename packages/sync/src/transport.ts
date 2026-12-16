/**
 * The one thing a sync backend has to do: take operations, and hand back the
 * ones this device has not seen. Everything about Supabase, HTTP, auth and
 * retries lives behind this interface, so the queue and the conflict rules can
 * be tested without a network and a different backend stays a single file.
 */

import type { SyncEntity, SyncOperation } from '@noto/shared-types';

export interface RemoteOperation {
  /** The client's own id for the operation, echoed back. */
  id: string;
  deviceId: string;
  entity: SyncEntity;
  entityId: string;
  op: 'upsert' | 'delete';
  baseRev: number | null;
  payload: unknown;
  createdAt: number;
  /** Set on operations the server hands back from a pull. */
  serverRev?: number;
  /** The name of the device that wrote it, when the backend knows it. */
  deviceName?: string;
}

export interface PushResult {
  accepted: string[];
  conflicts: { id: string; entityId: string; serverRev: number }[];
  errors: { id: string; message: string }[];
}

export interface PullResult {
  operations: RemoteOperation[];
  /** Opaque to the engine; the transport decides what a cursor means. */
  cursor: string | null;
}

export interface SyncTransport {
  readonly name: string;
  push(operations: RemoteOperation[]): Promise<PushResult>;
  pull(cursor: string | null): Promise<PullResult>;
}

export const toRemoteOperation = (operation: SyncOperation): RemoteOperation => ({
  id: operation.id,
  deviceId: operation.deviceId,
  entity: operation.entity,
  entityId: operation.entityId,
  op: operation.op,
  baseRev: operation.baseRev,
  payload: operation.payloadJson ? (JSON.parse(operation.payloadJson) as unknown) : null,
  createdAt: operation.createdAt,
});

/**
 * An in-memory server with the one rule that matters: a body write is only
 * accepted when the revision it was built on is the revision the server holds.
 * Used by the tests, and by the app when no backend is configured.
 */
export class MemoryTransport implements SyncTransport {
  readonly name = 'memory';
  private readonly revisions = new Map<string, number>();
  private readonly log: { operation: RemoteOperation; serverRev: number }[] = [];
  private serverRev = 0;
  /** Set to make every push fail, the way a dead network does. */
  failWith: string | null = null;

  revisionOf(entityId: string, entity = 'document_body'): number | undefined {
    return this.revisions.get(`${entity}:${entityId}`);
  }

  async push(operations: RemoteOperation[]): Promise<PushResult> {
    if (this.failWith) throw new Error(this.failWith);
    const result: PushResult = { accepted: [], conflicts: [], errors: [] };
    for (const operation of operations) {
      // Only a body carries a revision. A title or folder change is metadata and
      // the newest one wins; the text is what must never be overwritten blindly.
      const key = `${operation.entity}:${operation.entityId}`;
      const serverRev = this.revisions.get(key) ?? 0;
      if (operation.entity === 'document_body' && operation.op === 'upsert') {
        const base = operation.baseRev ?? 0;
        // First write of an entity is base 1 against a server rev of 0.
        const expected = serverRev === 0 ? 1 : serverRev;
        if (base !== expected) {
          result.conflicts.push({ id: operation.id, entityId: operation.entityId, serverRev });
          continue;
        }
        this.revisions.set(key, base + 1);
      }
      this.serverRev += 1;
      this.log.push({ operation, serverRev: this.serverRev });
      result.accepted.push(operation.id);
    }
    return result;
  }

  async pull(cursor: string | null): Promise<PullResult> {
    if (this.failWith) throw new Error(this.failWith);
    const after = cursor ? Number(cursor) : 0;
    const operations = this.log.filter((entry) => entry.serverRev > after).map((entry) => entry.operation);
    return { operations, cursor: String(this.serverRev) };
  }
}
