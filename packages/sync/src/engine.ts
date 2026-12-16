/**
 * The drainer. It moves the local outbox to the server and records what came
 * back: accepted rows are done, a rejected revision becomes a conflict the user
 * has to settle, and a network failure leaves the row queued for the next try.
 *
 * It never touches document text itself. A conflict is a report, not a merge:
 * the app decides what to show, which is what keeps the revision guard in the
 * store the only thing that can overwrite a body.
 */

import type { SyncOperation, SyncOperationStatus } from '@noto/shared-types';
import { toRemoteOperation, type SyncTransport } from './transport.js';

/** The slice of the store the engine needs. Keeps it testable without SQLite. */
export interface OutboxPort {
  listSyncOperations(status?: SyncOperationStatus): Promise<SyncOperation[]>;
  markSyncOperation(id: string, status: SyncOperationStatus, error?: string | null): Promise<void>;
  countPendingSyncOperations(): Promise<number>;
}

export interface ConflictReport {
  operationId: string;
  entity: string;
  entityId: string;
  serverRev: number;
}

export interface DrainOutcome {
  attempted: number;
  accepted: number;
  conflicts: ConflictReport[];
  failed: { id: string; message: string }[];
  pendingAfter: number;
}

export class SyncEngine {
  constructor(
    private readonly transport: SyncTransport,
    private readonly outbox: OutboxPort,
  ) {}

  /** Pushes everything waiting. Safe to call as often as you like. */
  async drain(): Promise<DrainOutcome> {
    const waiting = [...(await this.outbox.listSyncOperations('pending')), ...(await this.outbox.listSyncOperations('failed'))];
    if (waiting.length === 0) {
      return { attempted: 0, accepted: 0, conflicts: [], failed: [], pendingAfter: 0 };
    }
    for (const operation of waiting) {
      await this.outbox.markSyncOperation(operation.id, 'sent');
    }

    let result;
    try {
      result = await this.transport.push(waiting.map(toRemoteOperation));
    } catch (error) {
      // The network is down: everything goes back in the queue with the reason.
      const message = error instanceof Error ? error.message : String(error);
      for (const operation of waiting) {
        await this.outbox.markSyncOperation(operation.id, 'failed', message);
      }
      return {
        attempted: waiting.length,
        accepted: 0,
        conflicts: [],
        failed: waiting.map((operation) => ({ id: operation.id, message })),
        pendingAfter: await this.outbox.countPendingSyncOperations(),
      };
    }

    for (const id of result.accepted) {
      await this.outbox.markSyncOperation(id, 'acked');
    }
    for (const conflict of result.conflicts) {
      await this.outbox.markSyncOperation(conflict.id, 'failed', `conflict: server revision ${conflict.serverRev}`);
    }
    for (const failure of result.errors) {
      await this.outbox.markSyncOperation(failure.id, 'failed', failure.message);
    }

    return {
      attempted: waiting.length,
      accepted: result.accepted.length,
      conflicts: result.conflicts.map((conflict) => {
        const operation = waiting.find((candidate) => candidate.id === conflict.id);
        return {
          operationId: conflict.id,
          entity: operation?.entity ?? 'document_body',
          entityId: conflict.entityId,
          serverRev: conflict.serverRev,
        };
      }),
      failed: result.errors,
      pendingAfter: await this.outbox.countPendingSyncOperations(),
    };
  }
}
