export { MemoryTransport, toRemoteOperation } from './transport.js';
export type { PullResult, PushResult, RemoteOperation, SyncTransport } from './transport.js';
export { SyncEngine } from './engine.js';
export type { ConflictReport, DrainOutcome, OutboxPort } from './engine.js';
export { hasUnsyncedChanges, mergeRemote, resolveConflict, toRemoteChanges } from './merge.js';
export { readSyncConfig, tokenRole } from './config.js';
export { SupabaseAuth, SupabaseTransport, downloadAttachment, needsRefresh, toOperation, uploadAttachment } from './supabase.js';
export type { AttachmentUpload, SupabaseConfig, SupabaseSession } from './supabase.js';
export { planAttachmentUploads, runAttachmentUploads } from './attachments.js';
export type {
  RefusedUpload,
  UploadCandidate,
  UploadLimits,
  UploadPlan,
  UploadPort,
  UploadProgress,
  UploadReport,
} from './attachments.js';
export type { SyncConfig, SyncConfigInput } from './config.js';
export type {
  ConflictChoice,
  ConflictResolution,
  LocalDocumentState,
  MergeConflict,
  MergeResult,
  RemoteChange,
} from './merge.js';
