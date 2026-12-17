import type {
  Attachment,
  JournalEntry,
  SyncDevice,
  SyncEntity,
  SyncOperation,
  SyncOperationStatus,
  Folder,
  DocumentPreferences,
  DocumentRecord,
  DocumentSummary,
  EditorType,
  Session,
  Tab,
  TabGroup,
  Workspace,
} from '@noto/shared-types';

export interface NewDocumentInput {
  workspaceId: string;
  title?: string;
  editorType?: EditorType;
}

/** A document that arrived from another device, keeping the server's identity. */
export interface AdoptDocumentInput {
  id: string;
  workspaceId: string;
  title?: string;
  editorType?: EditorType;
  text: string;
  format?: 'text' | 'rich';
  richJson?: string | null;
}

export interface BodyInput {
  text: string;
  richJson?: string | null;
  format: 'text' | 'rich';
  /** True when the rich snapshot no longer matches the text (edited in code mode). */
  richStale?: boolean;
}

export interface NewWorkspaceInput {
  name: string;
}

export interface NewFolderInput {
  workspaceId: string;
  name: string;
  parentId?: string | null;
}

export interface NewAttachmentInput {
  documentId: string;
  filename: string;
  mimeType: string;
  bytes: Uint8Array;
}

export interface NewGroupInput {
  workspaceId: string | null;
  name: string;
  colorHex: string;
  colorToken?: string;
  icon?: string | null;
  isDefault?: boolean;
}

export interface GroupPatch {
  name?: string;
  colorHex?: string;
  colorToken?: string;
  icon?: string | null;
  position?: string;
  collapsed?: boolean;
  pinned?: boolean;
}

export interface TabInput {
  id?: string;
  sessionId: string;
  documentId: string;
  groupId?: string | null;
  position?: string;
  pinned?: boolean;
  editorType?: EditorType;
  cursorJson?: string | null;
  scrollTop?: number;
  dirty?: boolean;
}

/** The whole platform difference between desktop and web, in one interface. */
export interface StorePort {
  readonly engine: 'sqlite' | 'dexie';
  init(): Promise<void>;
  close(): Promise<void>;

  listWorkspaces(): Promise<Workspace[]>;
  ensureDefaultWorkspace(): Promise<Workspace>;
  createWorkspace(input: NewWorkspaceInput): Promise<Workspace>;
  renameWorkspace(id: string, name: string): Promise<Workspace>;
  deleteWorkspace(id: string): Promise<void>;

  listFolders(workspaceId: string): Promise<Folder[]>;
  createFolder(input: NewFolderInput): Promise<Folder>;
  renameFolder(id: string, name: string): Promise<Folder>;
  moveFolder(id: string, parentId: string | null): Promise<Folder>;
  deleteFolder(id: string): Promise<void>;
  setDocumentFolder(documentId: string, folderId: string | null): Promise<DocumentSummary>;

  createDocument(input: NewDocumentInput): Promise<DocumentRecord>;
  /**
   * Write a document that arrived from the server. It keeps the server's id and
   * is deliberately not queued in the outbox: this device learned it, it did not
   * author it, so pushing it back would be a pointless round trip.
   */
  adoptDocument(input: AdoptDocumentInput): Promise<DocumentRecord>;
  getDocument(id: string): Promise<DocumentRecord | null>;
  listDocuments(workspaceId: string): Promise<DocumentSummary[]>;
  saveBody(documentId: string, body: BodyInput, expectedRev: number): Promise<DocumentRecord>;
  renameDocument(id: string, title: string): Promise<DocumentSummary>;

  getActiveSession(): Promise<Session>;
  listTabs(sessionId: string): Promise<Tab[]>;
  upsertTab(tab: TabInput): Promise<Tab>;
  deleteTab(id: string): Promise<void>;

  createGroup(input: NewGroupInput): Promise<TabGroup>;
  updateGroup(id: string, patch: GroupPatch): Promise<TabGroup>;
  listGroups(workspaceId: string | null): Promise<TabGroup[]>;
  deleteGroup(id: string): Promise<void>;

  getPreference<T = unknown>(key: string): Promise<T | null>;
  setPreference(key: string, value: unknown): Promise<void>;
  ensureSyncDevice(input: { name: string; platform: 'web' | 'windows' }): Promise<SyncDevice>;
  enqueueSyncOperation(input: {
    entity: SyncEntity;
    entityId: string;
    op: 'upsert' | 'delete';
    baseRev?: number | null;
    payload?: unknown;
  }): Promise<SyncOperation>;
  listSyncOperations(status?: SyncOperationStatus): Promise<SyncOperation[]>;
  markSyncOperation(id: string, status: SyncOperationStatus, error?: string | null): Promise<void>;
  countPendingSyncOperations(): Promise<number>;

  writeJournal(entry: JournalEntry): Promise<void>;
  listJournal(): Promise<JournalEntry[]>;
  clearJournal(documentId: string): Promise<void>;

  addAttachment(input: NewAttachmentInput): Promise<Attachment>;
  listAttachments(documentId: string): Promise<Attachment[]>;
  getAttachmentBytes(id: string): Promise<Uint8Array | null>;
  /** Optional: a backend that keeps the bytes in a file system drops its own copy. */
  dropAttachmentBytes?(id: string): Promise<void>;
  deleteAttachment(id: string): Promise<void>;

  getDocumentPreferences(documentId: string): Promise<DocumentPreferences | null>;
  setDocumentPreferences(prefs: DocumentPreferences): Promise<void>;
}

export class RevConflictError extends Error {
  constructor(
    readonly documentId: string,
    readonly expected: number,
    readonly actual: number,
  ) {
    super(`revision conflict on ${documentId}: expected ${expected}, stored ${actual}`);
    this.name = 'RevConflictError';
  }
}

export class GroupDefaultConflictError extends Error {
  constructor(readonly workspaceId: string | null) {
    super(`a default group already exists for workspace ${workspaceId ?? '(global)'}`);
    this.name = 'GroupDefaultConflictError';
  }
}
