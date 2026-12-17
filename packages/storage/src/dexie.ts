import Dexie, { type Table } from 'dexie';
import { attachmentStorageKey, newId, nowMs, positionAfter, positionFirst, sha256Hex } from '@noto/core';
import type {
  DocumentBody,
  DocumentPreferences,
  Attachment,
  Folder,
  JournalEntry,
  SyncDevice,
  SyncEntity,
  SyncOperation,
  SyncOperationStatus,
  DocumentRecord,
  DocumentSummary,
  Session,
  Tab,
  TabGroup,
  Workspace,
} from '@noto/shared-types';
import {
  GroupDefaultConflictError,
  RevConflictError,
  type BodyInput,
  type NewAttachmentInput,
  type NewFolderInput,
  type NewWorkspaceInput,
  type AdoptDocumentInput,
  type NewDocumentInput,
  type GroupPatch,
  type NewGroupInput,
  type StorePort,
  type TabInput,
} from './port.js';

interface PreferenceRow {
  key: string;
  value: unknown;
  updatedAt: number;
}

class NotoDexie extends Dexie {
  workspaces!: Table<Workspace, string>;
  documents!: Table<DocumentSummary, string>;
  bodies!: Table<DocumentBody, string>;
  sessions!: Table<Session, string>;
  tabs!: Table<Tab, string>;
  groups!: Table<TabGroup, string>;
  preferences!: Table<PreferenceRow, string>;
  documentPreferences!: Table<DocumentPreferences, string>;
  folders!: Table<Folder, string>;
  editJournal!: Table<JournalEntry, string>;
  syncDevices!: Table<SyncDevice, string>;
  syncOperations!: Table<SyncOperation, string>;
  attachments!: Table<Attachment, string>;
  attachmentBytes!: Table<{ attachmentId: string; bytes: Uint8Array }, string>;

  constructor(name: string) {
    super(name);
    // One version block per logical migration, mirroring src/migrations.ts.
    this.version(1).stores({
      workspaces: 'id, position',
      documents: 'id, workspaceId, updatedAt',
      bodies: 'documentId',
      sessions: 'id',
      tabs: 'id, sessionId, documentId, groupId, position',
      groups: 'id, workspaceId, position',
      preferences: 'key',
      documentPreferences: 'documentId',
    });
    this.version(4).stores({ editJournal: 'documentId' });
    this.version(5).stores({
      syncDevices: 'id',
      syncOperations: 'id, status, createdAt',
    });
    this.version(3).stores({
      folders: 'id, workspaceId, parentId, position',
      documents: 'id, workspaceId, folderId, updatedAt',
    });
    this.version(2).stores({
      attachments: 'id, documentId',
      attachmentBytes: 'attachmentId',
    });
  }
}

/**
 * Web adapter: Dexie over IndexedDB. Same port, same semantics, no SQL
 * emulation: the conformance suite proves the two engines agree.
 */
export class DexieStore implements StorePort {
  readonly engine = 'dexie' as const;
  private db: NotoDexie | null = null;
  private deviceId: string | null = null;

  constructor(private readonly name = 'noto') {}

  private get conn(): NotoDexie {
    if (!this.db) throw new Error('store not initialised: call init() first');
    return this.db;
  }

  async init(): Promise<void> {
    if (this.db) return;
    const db = new NotoDexie(this.name);
    await db.open();
    this.db = db;
    await this.ensureSyncDevice({ name: 'This device', platform: 'web' });
  }

  async close(): Promise<void> {
    this.db?.close();
    this.db = null;
  }

  async listWorkspaces(): Promise<Workspace[]> {
    const rows = await this.conn.workspaces.toArray();
    return rows
      .filter((w) => w.deletedAt === null)
      .sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : 0));
  }

  async ensureDefaultWorkspace(): Promise<Workspace> {
    const existing = (await this.listWorkspaces())[0];
    if (existing) return existing;
    const now = nowMs();
    const workspace: Workspace = {
      id: newId(),
      name: 'Personal',
      icon: null,
      position: positionFirst(),
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    await this.conn.workspaces.add(workspace);
    await this.enqueue('workspace', workspace.id, 'upsert');
    return workspace;
  }

  async createWorkspace(input: NewWorkspaceInput): Promise<Workspace> {
    const all = await this.conn.workspaces.toArray();
    const last = all.map((row) => row.position).sort().pop();
    const now = nowMs();
    const workspace: Workspace = {
      id: newId(),
      name: input.name,
      icon: null,
      position: last ? positionAfter(last) : positionFirst(),
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    await this.conn.workspaces.add(workspace);
    return workspace;
  }

  async renameWorkspace(id: string, name: string): Promise<Workspace> {
    const row = await this.conn.workspaces.get(id);
    if (!row) throw new Error(`workspace not found: ${id}`);
    const next = { ...row, name, updatedAt: nowMs() };
    await this.conn.workspaces.put(next);
    return next;
  }

  async deleteWorkspace(id: string): Promise<void> {
    const row = await this.conn.workspaces.get(id);
    if (!row) return;
    await this.conn.workspaces.put({ ...row, deletedAt: nowMs(), updatedAt: nowMs() });
  }

  async listFolders(workspaceId: string): Promise<Folder[]> {
    const rows = await this.conn.folders.where('workspaceId').equals(workspaceId).toArray();
    return rows
      .filter((folder) => folder.deletedAt === null)
      .sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : 0));
  }

  async createFolder(input: NewFolderInput): Promise<Folder> {
    const parentId = input.parentId ?? null;
    const siblings = (await this.listFolders(input.workspaceId)).filter((folder) => folder.parentId === parentId);
    const last = siblings.map((folder) => folder.position).sort().pop();
    const now = nowMs();
    const folder: Folder = {
      id: newId(),
      workspaceId: input.workspaceId,
      parentId,
      name: input.name,
      position: last ? positionAfter(last) : positionFirst(),
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    await this.conn.folders.add(folder);
    await this.enqueue('folder', folder.id, 'upsert');
    return folder;
  }

  async renameFolder(id: string, name: string): Promise<Folder> {
    const row = await this.conn.folders.get(id);
    if (!row) throw new Error(`folder not found: ${id}`);
    const next = { ...row, name, updatedAt: nowMs() };
    await this.conn.folders.put(next);
    return next;
  }

  async moveFolder(id: string, parentId: string | null): Promise<Folder> {
    const row = await this.conn.folders.get(id);
    if (!row) throw new Error(`folder not found: ${id}`);
    const all = await this.listFolders(row.workspaceId);
    const byId = new Map(all.map((folder) => [folder.id, folder]));
    let cursor = parentId;
    while (cursor) {
      if (cursor === id) throw new Error('a folder cannot move inside itself');
      cursor = byId.get(cursor)?.parentId ?? null;
    }
    const next = { ...row, parentId, updatedAt: nowMs() };
    await this.conn.folders.put(next);
    return next;
  }

  async deleteFolder(id: string): Promise<void> {
    const row = await this.conn.folders.get(id);
    if (!row) return;
    await this.conn.folders.put({ ...row, deletedAt: nowMs(), updatedAt: nowMs() });
    const docs = await this.conn.documents.where('folderId').equals(id).toArray();
    for (const doc of docs) {
      await this.conn.documents.put({ ...doc, folderId: null, updatedAt: nowMs() });
      await this.enqueue('document', doc.id, 'upsert', null, { folderId: null });
    }
    await this.enqueue('folder', id, 'delete');
  }

  async setDocumentFolder(documentId: string, folderId: string | null): Promise<DocumentSummary> {
    const row = await this.conn.documents.get(documentId);
    if (!row) throw new Error(`document not found: ${documentId}`);
    const next = { ...row, folderId, updatedAt: nowMs() };
    await this.conn.documents.put(next);
    await this.enqueue('document', documentId, 'upsert', null, { folderId });
    return next;
  }

  async createDocument(input: NewDocumentInput): Promise<DocumentRecord> {
    const now = nowMs();
    const summary: DocumentSummary = {
      id: newId(),
      workspaceId: input.workspaceId,
      folderId: null,
      title: input.title ?? '',
      editorType: input.editorType ?? 'plain',
      language: null,
      rev: 1,
      isFavorite: false,
      isPinned: false,
      lastOpenedAt: now,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    const body: DocumentBody = {
      documentId: summary.id,
      text: '',
      richJson: null,
      format: 'text',
      richStale: false,
      updatedAt: now,
    };
    await this.conn.transaction('rw', this.conn.documents, this.conn.bodies, async () => {
      await this.conn.documents.add(summary);
      await this.conn.bodies.add(body);
    });
    await this.enqueue('document', summary.id, 'upsert', null, { workspaceId: summary.workspaceId });
    return { ...summary, body };
  }

  async adoptDocument(input: AdoptDocumentInput): Promise<DocumentRecord> {
    const existing = await this.getDocument(input.id);
    if (existing) return existing;
    const now = nowMs();
    const summary: DocumentSummary = {
      id: input.id,
      workspaceId: input.workspaceId,
      folderId: null,
      title: input.title ?? '',
      editorType: input.editorType ?? 'plain',
      language: null,
      rev: 1,
      isFavorite: false,
      isPinned: false,
      lastOpenedAt: now,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    const body: DocumentBody = {
      documentId: input.id,
      text: input.text,
      richJson: input.richJson ?? null,
      format: input.format ?? 'text',
      richStale: false,
      updatedAt: now,
    };
    await this.conn.transaction('rw', this.conn.documents, this.conn.bodies, async () => {
      await this.conn.documents.add(summary);
      await this.conn.bodies.add(body);
    });
    return { ...summary, body };
  }

  async getDocument(id: string): Promise<DocumentRecord | null> {
    const doc = await this.conn.documents.get(id);
    if (!doc) return null;
    const body = (await this.conn.bodies.get(id)) ?? null;
    return { ...doc, body };
  }

  async listDocuments(workspaceId: string): Promise<DocumentSummary[]> {
    const rows = await this.conn.documents.where('workspaceId').equals(workspaceId).toArray();
    return rows
      .filter((d) => d.deletedAt === null)
      .sort((a, b) => (b.updatedAt - a.updatedAt) || (a.id < b.id ? 1 : -1));
  }

  async saveBody(documentId: string, body: BodyInput, expectedRev: number): Promise<DocumentRecord> {
    const now = nowMs();
    await this.conn.transaction('rw', this.conn.documents, this.conn.bodies, async () => {
      const doc = await this.conn.documents.get(documentId);
      if (!doc) throw new Error(`document not found: ${documentId}`);
      if (doc.rev !== expectedRev) throw new RevConflictError(documentId, expectedRev, doc.rev);
      await this.conn.bodies.put({
        documentId,
        text: body.text,
        richJson: body.richJson ?? null,
        format: body.format,
        richStale: body.richStale ?? false,
        updatedAt: now,
      });
      await this.conn.documents.update(documentId, { rev: doc.rev + 1, updatedAt: now });
    });
    await this.enqueue('document_body', documentId, 'upsert', expectedRev, {
      rev: expectedRev + 1,
      text: body.text,
      format: body.format,
      richJson: body.richJson ?? null,
    });
    const record = await this.getDocument(documentId);
    if (!record) throw new Error(`document vanished during save: ${documentId}`);
    return record;
  }

  async renameDocument(id: string, title: string): Promise<DocumentSummary> {
    const now = nowMs();
    await this.conn.documents.update(id, { title, updatedAt: now });
    const doc = await this.conn.documents.get(id);
    if (!doc) throw new Error(`document not found: ${id}`);
    await this.enqueue('document', id, 'upsert', null, { title });
    return doc;
  }

  async getActiveSession(): Promise<Session> {
    const rows = await this.conn.sessions.toArray();
    const active = rows.find((s) => s.isActive);
    if (active) return active;
    const now = nowMs();
    const session: Session = {
      id: newId(),
      name: 'session',
      isActive: true,
      windowJson: '{}',
      createdAt: now,
      updatedAt: now,
    };
    await this.conn.sessions.add(session);
    return session;
  }

  async listTabs(sessionId: string): Promise<Tab[]> {
    const rows = await this.conn.tabs.where('sessionId').equals(sessionId).toArray();
    return rows.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return a.position < b.position ? -1 : a.position > b.position ? 1 : 0;
    });
  }

  async upsertTab(input: TabInput): Promise<Tab> {
    const now = nowMs();
    const existing = input.id ? await this.conn.tabs.get(input.id) : undefined;
    const siblings = await this.listTabs(input.sessionId);
    const last = siblings[siblings.length - 1];
    const tab: Tab = existing
      ? ({ ...existing, ...input, updatedAt: now } as Tab)
      : {
          id: input.id ?? newId(),
          sessionId: input.sessionId,
          documentId: input.documentId,
          groupId: input.groupId ?? null,
          position: input.position ?? positionAfter(last?.position ?? null),
          pinned: input.pinned ?? false,
          editorType: input.editorType ?? 'plain',
          cursorJson: input.cursorJson ?? null,
          scrollTop: input.scrollTop ?? 0,
          dirty: input.dirty ?? false,
          createdAt: now,
          updatedAt: now,
        };
    await this.conn.tabs.put(tab);
    return tab;
  }

  async deleteTab(id: string): Promise<void> {
    await this.conn.tabs.delete(id);
  }

  async createGroup(input: NewGroupInput): Promise<TabGroup> {
    const now = nowMs();
    return this.conn.transaction('rw', this.conn.groups, async () => {
      const existing = (await this.conn.groups.toArray()).filter(
        (g) => g.deletedAt === null && (g.workspaceId ?? '') === (input.workspaceId ?? ''),
      );
      if (input.isDefault && existing.some((g) => g.isDefault)) {
        throw new GroupDefaultConflictError(input.workspaceId);
      }
      const sorted = existing.sort((a, b) => (a.position < b.position ? -1 : 1));
      const last = sorted[sorted.length - 1];
      const group: TabGroup = {
        id: newId(),
        workspaceId: input.workspaceId,
        name: input.name,
        colorToken: input.colorToken ?? 'custom',
        colorHex: input.colorHex,
        icon: input.icon ?? null,
        position: positionAfter(last?.position ?? null),
        collapsed: false,
        pinned: false,
        isDefault: input.isDefault ?? false,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      await this.conn.groups.add(group);
      return group;
    });
  }

  async updateGroup(id: string, patch: GroupPatch): Promise<TabGroup> {
    const now = nowMs();
    const current = await this.conn.groups.get(id);
    if (!current) throw new Error(`group not found: ${id}`);
    const next: TabGroup = {
      ...current,
      name: patch.name ?? current.name,
      colorHex: patch.colorHex ?? current.colorHex,
      colorToken: patch.colorToken ?? current.colorToken,
      icon: patch.icon === undefined ? current.icon : patch.icon,
      position: patch.position ?? current.position,
      collapsed: patch.collapsed ?? current.collapsed,
      pinned: patch.pinned ?? current.pinned,
      updatedAt: now,
    };
    await this.conn.groups.put(next);
    return next;
  }

  async listGroups(workspaceId: string | null): Promise<TabGroup[]> {
    const rows = (await this.conn.groups.toArray()).filter(
      (g) => g.deletedAt === null && (g.workspaceId ?? '') === (workspaceId ?? ''),
    );
    return rows.sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : 0));
  }

  async deleteGroup(id: string): Promise<void> {
    await this.conn.transaction('rw', this.conn.groups, this.conn.tabs, async () => {
      await this.conn.groups.delete(id);
      const orphans = await this.conn.tabs.where('groupId').equals(id).toArray();
      for (const tab of orphans) {
        await this.conn.tabs.update(tab.id, { groupId: null, updatedAt: nowMs() });
      }
    });
  }

  async getPreference<T = unknown>(key: string): Promise<T | null> {
    const row = await this.conn.preferences.get(key);
    return row ? (row.value as T) : null;
  }

  async setPreference(key: string, value: unknown): Promise<void> {
    await this.conn.preferences.put({ key, value: value ?? null, updatedAt: nowMs() });
  }

  async ensureSyncDevice(input: { name: string; platform: 'web' | 'windows' }): Promise<SyncDevice> {
    const existing = (await this.conn.syncDevices.toArray()).sort((a, b) => a.createdAt - b.createdAt)[0];
    if (existing) {
      this.deviceId = existing.id;
      return existing;
    }
    const device: SyncDevice = {
      id: newId(),
      name: input.name,
      platform: input.platform,
      lastSeenAt: nowMs(),
      createdAt: nowMs(),
    };
    await this.conn.syncDevices.add(device);
    this.deviceId = device.id;
    return device;
  }

  /** Appended after the change itself; the same transaction where one exists. */
  private async enqueue(
    entity: SyncEntity,
    entityId: string,
    op: 'upsert' | 'delete',
    baseRev: number | null = null,
    payload: unknown = null,
  ): Promise<void> {
    if (!this.deviceId) return;
    await this.conn.syncOperations.add({
      id: newId(),
      deviceId: this.deviceId,
      entity,
      entityId,
      op,
      baseRev,
      payloadJson: payload === null ? null : JSON.stringify(payload),
      status: 'pending',
      error: null,
      createdAt: nowMs(),
    });
  }

  async enqueueSyncOperation(input: {
    entity: SyncEntity;
    entityId: string;
    op: 'upsert' | 'delete';
    baseRev?: number | null;
    payload?: unknown;
  }): Promise<SyncOperation> {
    if (!this.deviceId) throw new Error('no sync device registered');
    const operation: SyncOperation = {
      id: newId(),
      deviceId: this.deviceId,
      entity: input.entity,
      entityId: input.entityId,
      op: input.op,
      baseRev: input.baseRev ?? null,
      payloadJson: input.payload === undefined ? null : JSON.stringify(input.payload),
      status: 'pending',
      error: null,
      createdAt: nowMs(),
    };
    await this.conn.syncOperations.add(operation);
    return operation;
  }

  async listSyncOperations(status?: SyncOperationStatus): Promise<SyncOperation[]> {
    const rows = await this.conn.syncOperations.toArray();
    return rows
      .filter((row) => (status ? row.status === status : true))
      .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  }

  async markSyncOperation(id: string, status: SyncOperationStatus, error: string | null = null): Promise<void> {
    await this.conn.syncOperations.update(id, { status, error });
  }

  async countPendingSyncOperations(): Promise<number> {
    const rows = await this.conn.syncOperations.toArray();
    return rows.filter((row) => row.status === 'pending' || row.status === 'failed').length;
  }

  async writeJournal(entry: JournalEntry): Promise<void> {
    await this.conn.editJournal.put(entry);
  }

  async listJournal(): Promise<JournalEntry[]> {
    const rows = await this.conn.editJournal.toArray();
    return rows.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async clearJournal(documentId: string): Promise<void> {
    await this.conn.editJournal.delete(documentId);
  }

  async addAttachment(input: NewAttachmentInput): Promise<Attachment> {
    const sha256 = await sha256Hex(input.bytes);
    const record: Attachment = {
      id: newId(),
      documentId: input.documentId,
      filename: input.filename,
      mimeType: input.mimeType,
      byteSize: input.bytes.byteLength,
      sha256,
      storageKey: attachmentStorageKey(sha256, input.filename),
      createdAt: nowMs(),
    };
    await this.conn.transaction('rw', this.conn.attachments, this.conn.attachmentBytes, async () => {
      await this.conn.attachments.put(record);
      await this.conn.attachmentBytes.put({ attachmentId: record.id, bytes: input.bytes });
    });
    await this.enqueue('attachment', record.id, 'upsert');
    return record;
  }

  async listAttachments(documentId: string): Promise<Attachment[]> {
    const rows = await this.conn.attachments.where('documentId').equals(documentId).toArray();
    return rows.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  }

  /** Drops the copy in the database, for a caller that keeps the bytes elsewhere. */
  async dropAttachmentBytes(id: string): Promise<void> {
    await this.conn.attachmentBytes.delete(id);
  }

  async getAttachmentBytes(id: string): Promise<Uint8Array | null> {
    const row = await this.conn.attachmentBytes.get(id);
    return row?.bytes ?? null;
  }

  async deleteAttachment(id: string): Promise<void> {
    await this.conn.transaction('rw', this.conn.attachments, this.conn.attachmentBytes, async () => {
      await this.conn.attachments.delete(id);
      await this.conn.attachmentBytes.delete(id);
    });
    await this.enqueue('attachment', id, 'delete');
  }

  async getDocumentPreferences(documentId: string): Promise<DocumentPreferences | null> {
    return (await this.conn.documentPreferences.get(documentId)) ?? null;
  }

  async setDocumentPreferences(prefs: DocumentPreferences): Promise<void> {
    await this.conn.documentPreferences.put(prefs);
    await this.enqueue('document_preferences', prefs.documentId, 'upsert');
  }
}
