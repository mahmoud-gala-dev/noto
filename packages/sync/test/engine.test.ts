import { describe, expect, it } from 'vitest';
import type { SyncOperation, SyncOperationStatus } from '@noto/shared-types';
import { MemoryTransport, SyncEngine, type OutboxPort } from '@noto/sync';

class FakeOutbox implements OutboxPort {
  rows: SyncOperation[] = [];
  private counter = 0;

  add(partial: Partial<SyncOperation> & { entity: SyncOperation['entity']; entityId: string; baseRev?: number | null }): SyncOperation {
    this.counter += 1;
    const operation: SyncOperation = {
      id: `op-${this.counter}`,
      deviceId: 'device-1',
      entity: partial.entity,
      entityId: partial.entityId,
      op: partial.op ?? 'upsert',
      baseRev: partial.baseRev ?? null,
      payloadJson: partial.payloadJson ?? null,
      status: 'pending',
      error: null,
      createdAt: this.counter,
    };
    this.rows.push(operation);
    return operation;
  }

  async listSyncOperations(status?: SyncOperationStatus): Promise<SyncOperation[]> {
    return status ? this.rows.filter((row) => row.status === status) : [...this.rows];
  }

  async markSyncOperation(id: string, status: SyncOperationStatus, error: string | null = null): Promise<void> {
    const row = this.rows.find((candidate) => candidate.id === id);
    if (row) {
      row.status = status;
      row.error = error;
    }
  }

  async countPendingSyncOperations(): Promise<number> {
    return this.rows.filter((row) => row.status === 'pending' || row.status === 'failed').length;
  }
}

describe('sync engine', () => {
  it('keeps the queue when the network is down and drains it when it returns', async () => {
    const outbox = new FakeOutbox();
    outbox.add({ entity: 'document_body', entityId: 'doc-1', baseRev: 1, payloadJson: '{"rev":2,"text":"offline text"}' });

    const offline = {
      name: 'offline',
      push: async () => {
        throw new Error('network unreachable');
      },
      pull: async () => ({ operations: [], cursor: null }),
    };
    const first = await new SyncEngine(offline, outbox).drain();
    expect(first.accepted).toBe(0);
    expect(first.failed[0].message).toContain('network unreachable');
    expect(outbox.rows[0].status).toBe('failed');
    expect(outbox.rows[0].payloadJson).toContain('offline text');

    const second = await new SyncEngine(new MemoryTransport(), outbox).drain();
    expect(second.accepted).toBe(1);
    expect(second.pendingAfter).toBe(0);
    expect(outbox.rows[0].status).toBe('acked');
  });

  it('drains the queue and marks what the server accepted', async () => {
    const outbox = new FakeOutbox();
    outbox.add({ entity: 'workspace', entityId: 'ws-1' });
    outbox.add({ entity: 'document', entityId: 'doc-1', baseRev: 1 });
    outbox.add({ entity: 'document_body', entityId: 'doc-1', baseRev: 1, payloadJson: '{"rev":2}' });
    const engine = new SyncEngine(new MemoryTransport(), outbox);

    const outcome = await engine.drain();

    expect(outcome.attempted).toBe(3);
    expect(outcome.accepted).toBe(3);
    expect(outcome.conflicts).toEqual([]);
    expect(outcome.pendingAfter).toBe(0);
    expect(outbox.rows.every((row) => row.status === 'acked')).toBe(true);
  });

  it('reports a stale revision as a conflict and keeps the row for the user', async () => {
    const transport = new MemoryTransport();
    const outbox = new FakeOutbox();
    // Someone else's device already wrote revision 2 of this document.
    await transport.push([
      { id: 'other-1', deviceId: 'device-2', entity: 'document_body', entityId: 'doc-1', op: 'upsert', baseRev: 1, payload: null, createdAt: 1 },
      { id: 'other-2', deviceId: 'device-2', entity: 'document_body', entityId: 'doc-1', op: 'upsert', baseRev: 2, payload: null, createdAt: 2 },
    ]);
    const stale = outbox.add({ entity: 'document_body', entityId: 'doc-1', baseRev: 1 });
    const engine = new SyncEngine(transport, outbox);

    const outcome = await engine.drain();

    expect(outcome.accepted).toBe(0);
    expect(outcome.conflicts).toHaveLength(1);
    expect(outcome.conflicts[0]?.serverRev).toBe(3);
    const row = outbox.rows.find((candidate) => candidate.id === stale.id);
    expect(row?.status).toBe('failed');
    expect(row?.error).toContain('conflict');
  });

  it('puts everything back in the queue when the network is down, and retries later', async () => {
    const transport = new MemoryTransport();
    transport.failWith = 'offline';
    const outbox = new FakeOutbox();
    outbox.add({ entity: 'document_body', entityId: 'doc-1', baseRev: 1 });
    const engine = new SyncEngine(transport, outbox);

    const offline = await engine.drain();
    expect(offline.accepted).toBe(0);
    expect(offline.failed[0]?.message).toBe('offline');
    expect(outbox.rows[0]?.status).toBe('failed');
    expect(outbox.rows[0]?.error).toBe('offline');

    transport.failWith = null;
    const online = await engine.drain();
    expect(online.accepted).toBe(1);
    expect(outbox.rows[0]?.status).toBe('acked');
    expect(outbox.rows[0]?.error).toBeNull();
  });

  it('does nothing, and calls nothing, when the queue is empty', async () => {
    let pushes = 0;
    const transport = new MemoryTransport();
    const counting = {
      name: 'counting',
      async push(operations: Parameters<typeof transport.push>[0]) {
        pushes += 1;
        return transport.push(operations);
      },
      pull: transport.pull.bind(transport),
    };
    const engine = new SyncEngine(counting, new FakeOutbox());
    const outcome = await engine.drain();
    expect(outcome.attempted).toBe(0);
    expect(pushes).toBe(0);
  });
});
