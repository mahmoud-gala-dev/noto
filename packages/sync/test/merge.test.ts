import { describe, expect, it } from 'vitest';
import { hasUnsyncedChanges, mergeRemote, resolveConflict, toRemoteChanges, type LocalDocumentState, type RemoteChange } from '../src/index';

const local = (over: Partial<LocalDocumentState> = {}): LocalDocumentState => ({
  documentId: 'doc-1',
  title: 'Notes',
  body: 'local text',
  revision: 3,
  dirty: false,
  ...over,
});

const change = (over: Partial<RemoteChange> = {}): RemoteChange => ({
  documentId: 'doc-1',
  body: 'remote text',
  serverRev: 4,
  deviceId: 'device-b',
  updatedAt: '2026-12-16T10:00:00.000Z',
  ...over,
});

describe('mergeRemote', () => {
  it('takes the remote text when the local copy has no unsent edits', () => {
    const result = mergeRemote([local()], [change()]);
    expect(result.conflicts).toEqual([]);
    expect(result.applied).toHaveLength(1);
    expect(result.applied[0].body).toBe('remote text');
    expect(result.applied[0].revision).toBe(4);
    expect(result.applied[0].dirty).toBe(false);
  });

  it('never overwrites unsent local edits, and reports them as a conflict', () => {
    const result = mergeRemote([local({ dirty: true })], [change()]);
    expect(result.applied).toEqual([]);
    expect(result.conflicts).toHaveLength(1);
    expect(result.conflicts[0].localBody).toBe('local text');
    expect(result.conflicts[0].remoteBody).toBe('remote text');
    expect(result.conflicts[0].deviceId).toBe('device-b');
  });

  it('ignores a change at or below the revision already held', () => {
    const result = mergeRemote([local({ revision: 4 })], [change({ serverRev: 4 })]);
    expect(result.applied).toEqual([]);
    expect(result.conflicts).toEqual([]);
  });

  it('moves only the revision when both sides hold the same text', () => {
    const result = mergeRemote([local({ dirty: true })], [change({ body: 'local text' })]);
    expect(result.conflicts).toEqual([]);
    expect(result.applied[0].revision).toBe(4);
  });

  it('adds a document this device has never seen', () => {
    const result = mergeRemote([], [change({ documentId: 'doc-2', title: 'Fresh', body: 'from elsewhere' })]);
    expect(result.applied[0]).toMatchObject({ documentId: 'doc-2', title: 'Fresh', body: 'from elsewhere', revision: 4 });
  });
});

describe('resolveConflict', () => {
  const conflict = mergeRemote([local({ dirty: true })], [change()]).conflicts[0];

  it('keeps this device text when the person picks mine', () => {
    const resolution = resolveConflict(conflict, 'mine');
    expect(resolution.body).toBe('local text');
    expect(resolution.keepLocal).toBe(true);
    expect(resolution.baseRev).toBe(4);
  });

  it('takes the other device text when the person picks theirs', () => {
    const resolution = resolveConflict(conflict, 'theirs');
    expect(resolution.body).toBe('remote text');
    expect(resolution.keepLocal).toBe(false);
  });

  it('names the other device instead of its id when the backend supplies a name', () => {
    const named = mergeRemote([local({ dirty: true })], [change({ deviceId: 'uuid-1', deviceName: 'Kitchen laptop' })]);
    expect(named.conflicts[0].deviceId).toBe('Kitchen laptop');
  });

  it('keeps both, local first, when the person picks both', () => {
    const resolution = resolveConflict(conflict, 'both');
    expect(resolution.body).toBe('local text\n\n---\n\nremote text');
    expect(resolution.keepLocal).toBe(true);
  });
});

describe('toRemoteChanges', () => {
  it('folds a body and a title operation for one document into one change', () => {
    const changes = toRemoteChanges([
      {
        id: 'op-1',
        deviceId: 'device-b',
        entity: 'document_body',
        entityId: 'doc-1',
        op: 'upsert',
        baseRev: 3,
        payload: { text: 'remote text' },
        createdAt: Date.parse('2026-12-16T10:00:00.000Z'),
        serverRev: 4,
      },
      {
        id: 'op-2',
        deviceId: 'device-b',
        entity: 'document',
        entityId: 'doc-1',
        op: 'upsert',
        baseRev: 3,
        payload: { title: 'Renamed' },
        createdAt: Date.parse('2026-12-16T10:00:01.000Z'),
        serverRev: 5,
      },
    ]);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ documentId: 'doc-1', body: 'remote text', title: 'Renamed', serverRev: 5 });
  });
})
describe('hasUnsyncedChanges', () => {
  it('counts a pending, sent or failed operation for the document', () => {
    expect(hasUnsyncedChanges([{ entityId: 'doc-1', status: 'pending' }], 'doc-1')).toBe(true);
    expect(hasUnsyncedChanges([{ entityId: 'doc-1', status: 'failed' }], 'doc-1')).toBe(true);
    expect(hasUnsyncedChanges([{ entityId: 'doc-1', status: 'sent' }], 'doc-1')).toBe(true);
  });

  it('ignores another document and an already acknowledged one', () => {
    expect(hasUnsyncedChanges([{ entityId: 'doc-2', status: 'pending' }], 'doc-1')).toBe(false);
    expect(hasUnsyncedChanges([{ entityId: 'doc-1', status: 'acked' }], 'doc-1')).toBe(false);
    expect(hasUnsyncedChanges([], 'doc-1')).toBe(false);
  });
});
