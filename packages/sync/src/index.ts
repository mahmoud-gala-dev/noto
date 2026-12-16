export { MemoryTransport, toRemoteOperation } from './transport.js';
export type { PullResult, PushResult, RemoteOperation, SyncTransport } from './transport.js';
export { SyncEngine } from './engine.js';
export type { ConflictReport, DrainOutcome, OutboxPort } from './engine.js';
export { mergeRemote, resolveConflict, toRemoteChanges } from './merge.js';
export type {
  ConflictChoice,
  ConflictResolution,
  LocalDocumentState,
  MergeConflict,
  MergeResult,
  RemoteChange,
} from './merge.js';
