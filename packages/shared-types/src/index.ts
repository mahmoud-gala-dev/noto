/**
 * Entity types shared by every package. No dependencies, no runtime code:
 * this package is the vocabulary, not the behaviour.
 */

export type Id = string; // ULID, 26 chars, generated on the client
export type EpochMs = number;

export type EditorType = 'rich' | 'code' | 'plain';
export type BodyFormat = 'text' | 'rich';

export interface Workspace {
  id: Id;
  name: string;
  icon: string | null;
  position: string;
  createdAt: EpochMs;
  updatedAt: EpochMs;
  deletedAt: EpochMs | null;
}

export interface Folder {
  id: Id;
  workspaceId: Id;
  parentId: Id | null;
  name: string;
  position: string;
  createdAt: EpochMs;
  updatedAt: EpochMs;
  deletedAt: EpochMs | null;
}

export interface DocumentSummary {
  id: Id;
  workspaceId: Id | null;
  folderId: Id | null;
  title: string;
  editorType: EditorType;
  language: string | null;
  rev: number;
  isFavorite: boolean;
  isPinned: boolean;
  lastOpenedAt: EpochMs | null;
  createdAt: EpochMs;
  updatedAt: EpochMs;
  deletedAt: EpochMs | null;
}

export interface DocumentBody {
  documentId: Id;
  text: string | null;
  richJson: string | null;
  format: BodyFormat;
  richStale: boolean;
  updatedAt: EpochMs;
}

export interface DocumentRecord extends DocumentSummary {
  body: DocumentBody | null;
}

export interface TabGroup {
  id: Id;
  workspaceId: Id | null;
  name: string;
  colorToken: string;
  colorHex: string;
  icon: string | null;
  position: string;
  collapsed: boolean;
  pinned: boolean;
  isDefault: boolean;
  createdAt: EpochMs;
  updatedAt: EpochMs;
  deletedAt: EpochMs | null;
}

export interface Session {
  id: Id;
  name: string;
  isActive: boolean;
  windowJson: string;
  createdAt: EpochMs;
  updatedAt: EpochMs;
}

export interface Tab {
  id: Id;
  sessionId: Id;
  documentId: Id;
  groupId: Id | null;
  position: string;
  pinned: boolean;
  editorType: EditorType;
  cursorJson: string | null;
  scrollTop: number;
  dirty: boolean;
  createdAt: EpochMs;
  updatedAt: EpochMs;
}

export interface DocumentPreferences {
  documentId: Id;
  backgroundJson: string | null;
  fontFamily: string | null;
  fontSizePx: number | null;
  fontWeight: number | null;
  fontColor: string | null;
  lineHeight: number | null;
  letterSpacingPx: number | null;
  paragraphSpacingPx: number | null;
  textAlign: string | null;
  editorTheme: string | null;
  wordWrap: boolean | null;
  customJson: string;
  updatedAt: EpochMs;
}

/** A file stored beside a document. The bytes live in their own table; this is
 *  the metadata the UI lists. */
export interface Attachment {
  id: Id;
  documentId: Id;
  filename: string;
  mimeType: string;
  byteSize: number;
  sha256: string;
  storageKey: string;
  createdAt: EpochMs;
}

/** The text of a document as it was at the last keystroke, written before the
 *  debounced save. It exists so a crash between two saves loses nothing. */
export interface JournalEntry {
  documentId: Id;
  text: string;
  richJson: string | null;
  format: 'text' | 'rich';
  updatedAt: EpochMs;
}

export type SyncEntity =
  | 'workspace'
  | 'folder'
  | 'document'
  | 'document_body'
  | 'document_preferences'
  | 'tab_group'
  | 'attachment';

export type SyncOperationStatus = 'pending' | 'sent' | 'acked' | 'failed';

export interface SyncDevice {
  id: Id;
  name: string;
  platform: 'web' | 'windows';
  lastSeenAt: EpochMs | null;
  createdAt: EpochMs;
}

/** One local change waiting to reach the server. Appended in the same
 *  transaction as the change itself, so the queue cannot disagree with the data. */
export interface SyncOperation {
  id: Id;
  deviceId: Id;
  entity: SyncEntity;
  entityId: Id;
  op: 'upsert' | 'delete';
  baseRev: number | null;
  payloadJson: string | null;
  status: SyncOperationStatus;
  error: string | null;
  createdAt: EpochMs;
}
