import { DatabaseSync } from 'node:sqlite';
import { newId, nowMs, positionAfter, positionFirst } from '@noto/core';
import type {
  DocumentPreferences,
  DocumentRecord,
  DocumentSummary,
  EditorType,
  Session,
  Tab,
  TabGroup,
  Workspace,
} from '@noto/shared-types';
import { createHash } from 'node:crypto';
import { attachmentStorageKey } from '@noto/core';
import { MIGRATIONS } from './migrations.js';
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
import type {
  Attachment,
  Folder,
  JournalEntry,
  SyncDevice,
  SyncEntity,
  SyncOperation,
  SyncOperationStatus,
} from '@noto/shared-types';

type Row = Record<string, unknown>;

const bool = (v: unknown): boolean => v === 1 || v === true;
const int = (v: boolean): number => (v ? 1 : 0);

const asWorkspace = (r: Row): Workspace => ({
  id: String(r.id),
  name: String(r.name),
  icon: (r.icon as string | null) ?? null,
  position: String(r.position),
  createdAt: Number(r.created_at),
  updatedAt: Number(r.updated_at),
  deletedAt: r.deleted_at === null || r.deleted_at === undefined ? null : Number(r.deleted_at),
});

const asSummary = (r: Row): DocumentSummary => ({
  id: String(r.id),
  workspaceId: (r.workspace_id as string | null) ?? null,
  folderId: (r.folder_id as string | null) ?? null,
  title: String(r.title),
  editorType: String(r.editor_type) as EditorType,
  language: (r.language as string | null) ?? null,
  rev: Number(r.rev),
  isFavorite: bool(r.is_favorite),
  isPinned: bool(r.is_pinned),
  lastOpenedAt: r.last_opened_at === null || r.last_opened_at === undefined ? null : Number(r.last_opened_at),
  createdAt: Number(r.created_at),
  updatedAt: Number(r.updated_at),
  deletedAt: r.deleted_at === null || r.deleted_at === undefined ? null : Number(r.deleted_at),
});

const asTab = (r: Row): Tab => ({
  id: String(r.id),
  sessionId: String(r.session_id),
  documentId: String(r.document_id),
  groupId: (r.group_id as string | null) ?? null,
  position: String(r.position),
  pinned: bool(r.pinned),
  editorType: String(r.editor_type) as EditorType,
  cursorJson: (r.cursor_json as string | null) ?? null,
  scrollTop: Number(r.scroll_top),
  dirty: bool(r.dirty),
  createdAt: Number(r.created_at),
  updatedAt: Number(r.updated_at),
});

const asGroup = (r: Row): TabGroup => ({
  id: String(r.id),
  workspaceId: (r.workspace_id as string | null) ?? null,
  name: String(r.name),
  colorToken: (r.color_token as string | null) ?? 'custom',
  colorHex: String(r.color_hex),
  icon: (r.icon as string | null) ?? null,
  position: String(r.position),
  collapsed: bool(r.collapsed),
  pinned: bool(r.pinned),
  isDefault: bool(r.is_default),
  createdAt: Number(r.created_at),
  updatedAt: Number(r.updated_at),
  deletedAt: r.deleted_at === null || r.deleted_at === undefined ? null : Number(r.deleted_at),
});

const asSession = (r: Row): Session => ({
  id: String(r.id),
  name: String(r.name),
  isActive: bool(r.is_active),
  windowJson: String(r.window_json),
  createdAt: Number(r.created_at),
  updatedAt: Number(r.updated_at),
});

const asPreferences = (r: Row): DocumentPreferences => ({
  documentId: String(r.document_id),
  backgroundJson: (r.background_json as string | null) ?? null,
  fontFamily: (r.font_family as string | null) ?? null,
  fontSizePx: r.font_size_px === null || r.font_size_px === undefined ? null : Number(r.font_size_px),
  fontWeight: r.font_weight === null || r.font_weight === undefined ? null : Number(r.font_weight),
  fontColor: (r.font_color as string | null) ?? null,
  lineHeight: r.line_height === null || r.line_height === undefined ? null : Number(r.line_height),
  letterSpacingPx: r.letter_spacing_px === null || r.letter_spacing_px === undefined ? null : Number(r.letter_spacing_px),
  paragraphSpacingPx:
    r.paragraph_spacing_px === null || r.paragraph_spacing_px === undefined ? null : Number(r.paragraph_spacing_px),
  textAlign: (r.text_align as string | null) ?? null,
  editorTheme: (r.editor_theme as string | null) ?? null,
  wordWrap: r.word_wrap === null || r.word_wrap === undefined ? null : bool(r.word_wrap),
  customJson: String(r.custom_json ?? '{}'),
  updatedAt: Number(r.updated_at),
});

/**
 * Desktop adapter: SQLite in the Electron main process (or in Node during
 * tests). Uses node:sqlite so there is no native module to rebuild per ABI.
 */
export class SqliteStore implements StorePort {
  readonly engine = 'sqlite' as const;
  private db: DatabaseSync | null = null;
  private deviceId: string | null = null;

  constructor(private readonly path: string) {}

  private get conn(): DatabaseSync {
    if (!this.db) throw new Error('store not initialised: call init() first');
    return this.db;
  }

  async init(): Promise<void> {
    if (this.db) return;
    const db = new DatabaseSync(this.path);
    db.exec('PRAGMA foreign_keys = ON');
    if (this.path !== ':memory:') db.exec('PRAGMA journal_mode = WAL');
    db.exec(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
         version INTEGER PRIMARY KEY,
         name TEXT NOT NULL,
         applied_at INTEGER NOT NULL
       );`,
    );
    const applied = new Set(
      (db.prepare('SELECT version FROM schema_migrations').all() as Row[]).map((r) => Number(r.version)),
    );
    for (const migration of MIGRATIONS) {
      if (applied.has(migration.version)) continue;
      db.exec('BEGIN');
      try {
        db.exec(migration.sql);
        db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)').run(
          migration.version,
          migration.name,
          nowMs(),
        );
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        db.close();
        throw error;
      }
    }
    this.db = db;
    await this.ensureSyncDevice({ name: 'This device', platform: 'windows' });
  }

  async close(): Promise<void> {
    this.db?.close();
    this.db = null;
  }

  private tx<T>(fn: () => T): T {
    const db = this.conn;
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  async listWorkspaces(): Promise<Workspace[]> {
    const rows = this.conn
      .prepare('SELECT * FROM workspaces WHERE deleted_at IS NULL ORDER BY position')
      .all() as Row[];
    return rows.map(asWorkspace);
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
    this.conn
      .prepare(
        `INSERT INTO workspaces (id, name, icon, position, preferences_json, created_at, updated_at, deleted_at)
         VALUES (?, ?, ?, ?, '{}', ?, ?, NULL)`,
      )
      .run(workspace.id, workspace.name, workspace.icon, workspace.position, now, now);
    return workspace;
  }

  async createWorkspace(input: NewWorkspaceInput): Promise<Workspace> {
    const last = this.conn.prepare('SELECT position FROM workspaces ORDER BY position DESC LIMIT 1').get() as
      | Row
      | undefined;
    const now = nowMs();
    const workspace: Workspace = {
      id: newId(),
      name: input.name,
      icon: null,
      position: last ? positionAfter(String(last.position)) : positionFirst(),
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    this.conn
      .prepare(
        `INSERT INTO workspaces (id, name, icon, position, preferences_json, created_at, updated_at)
         VALUES (?, ?, NULL, ?, '{}', ?, ?)`,
      )
      .run(workspace.id, workspace.name, workspace.position, now, now);
    this.enqueue('workspace', workspace.id, 'upsert');
    return workspace;
  }

  async renameWorkspace(id: string, name: string): Promise<Workspace> {
    const now = nowMs();
    this.conn.prepare('UPDATE workspaces SET name = ?, updated_at = ? WHERE id = ?').run(name, now, id);
    const row = this.conn.prepare('SELECT * FROM workspaces WHERE id = ?').get(id) as Row | undefined;
    if (!row) throw new Error(`workspace not found: ${id}`);
    return asWorkspace(row);
  }

  async deleteWorkspace(id: string): Promise<void> {
    // Soft delete: the documents stay, the workspace stops being offered.
    this.conn
      .prepare('UPDATE workspaces SET deleted_at = ?, updated_at = ? WHERE id = ?')
      .run(nowMs(), nowMs(), id);
  }

  async listFolders(workspaceId: string): Promise<Folder[]> {
    const rows = this.conn
      .prepare('SELECT * FROM folders WHERE workspace_id = ? AND deleted_at IS NULL ORDER BY position')
      .all(workspaceId) as Row[];
    return rows.map((row) => ({
      id: String(row.id),
      workspaceId: String(row.workspace_id),
      parentId: (row.parent_id as string | null) ?? null,
      name: String(row.name),
      position: String(row.position),
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
      deletedAt: row.deleted_at === null || row.deleted_at === undefined ? null : Number(row.deleted_at),
    }));
  }

  async createFolder(input: NewFolderInput): Promise<Folder> {
    const parentId = input.parentId ?? null;
    const last = this.conn
      .prepare(
        `SELECT position FROM folders WHERE workspace_id = ? AND deleted_at IS NULL
           AND ((parent_id IS NULL AND ? IS NULL) OR parent_id = ?)
         ORDER BY position DESC LIMIT 1`,
      )
      .get(input.workspaceId, parentId, parentId) as Row | undefined;
    const now = nowMs();
    const folder: Folder = {
      id: newId(),
      workspaceId: input.workspaceId,
      parentId,
      name: input.name,
      position: last ? positionAfter(String(last.position)) : positionFirst(),
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    this.conn
      .prepare(
        `INSERT INTO folders (id, workspace_id, parent_id, name, position, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(folder.id, folder.workspaceId, folder.parentId, folder.name, folder.position, now, now);
    this.enqueue('folder', folder.id, 'upsert');
    return folder;
  }

  async renameFolder(id: string, name: string): Promise<Folder> {
    const now = nowMs();
    this.conn.prepare('UPDATE folders SET name = ?, updated_at = ? WHERE id = ?').run(name, now, id);
    const row = this.conn.prepare('SELECT * FROM folders WHERE id = ?').get(id) as Row | undefined;
    if (!row) throw new Error(`folder not found: ${id}`);
    return {
      id: String(row.id),
      workspaceId: String(row.workspace_id),
      parentId: (row.parent_id as string | null) ?? null,
      name: String(row.name),
      position: String(row.position),
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
      deletedAt: row.deleted_at === null || row.deleted_at === undefined ? null : Number(row.deleted_at),
    };
  }

  async moveFolder(id: string, parentId: string | null): Promise<Folder> {
    // A folder may not move inside itself or one of its own descendants.
    let cursor = parentId;
    const folders = await this.listFolders(
      String((this.conn.prepare('SELECT workspace_id FROM folders WHERE id = ?').get(id) as Row | undefined)?.workspace_id ?? ''),
    );
    const byId = new Map(folders.map((folder) => [folder.id, folder]));
    while (cursor) {
      if (cursor === id) throw new Error('a folder cannot move inside itself');
      cursor = byId.get(cursor)?.parentId ?? null;
    }
    this.conn
      .prepare('UPDATE folders SET parent_id = ?, updated_at = ? WHERE id = ?')
      .run(parentId, nowMs(), id);
    const row = this.conn.prepare('SELECT * FROM folders WHERE id = ?').get(id) as Row | undefined;
    if (!row) throw new Error(`folder not found: ${id}`);
    return {
      id: String(row.id),
      workspaceId: String(row.workspace_id),
      parentId: (row.parent_id as string | null) ?? null,
      name: String(row.name),
      position: String(row.position),
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
      deletedAt: row.deleted_at === null || row.deleted_at === undefined ? null : Number(row.deleted_at),
    };
  }

  async deleteFolder(id: string): Promise<void> {
    this.enqueue('folder', id, 'delete');
    const now = nowMs();
    this.conn.prepare('UPDATE documents SET folder_id = NULL, updated_at = ? WHERE folder_id = ?').run(now, id);
    this.conn.prepare('UPDATE folders SET deleted_at = ?, updated_at = ? WHERE id = ?').run(now, now, id);
  }

  async setDocumentFolder(documentId: string, folderId: string | null): Promise<DocumentSummary> {
    this.enqueue('document', documentId, 'upsert', null, { folderId });
    this.conn
      .prepare('UPDATE documents SET folder_id = ?, updated_at = ? WHERE id = ?')
      .run(folderId, nowMs(), documentId);
    const row = this.conn.prepare('SELECT * FROM documents WHERE id = ?').get(documentId) as Row | undefined;
    if (!row) throw new Error(`document not found: ${documentId}`);
    return asSummary(row);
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
    const format = input.format ?? 'text';
    this.tx(() => {
      this.conn
        .prepare(
          `INSERT INTO documents (id, workspace_id, folder_id, title, editor_type, language, rev, body_state,
             is_favorite, is_pinned, last_opened_at, created_at, updated_at, deleted_at)
           VALUES (?, ?, NULL, ?, ?, NULL, 1, 'clean', 0, 0, ?, ?, ?, NULL)`,
        )
        .run(input.id, input.workspaceId, summary.title, summary.editorType, now, now, now);
      this.conn
        .prepare(
          `INSERT INTO document_bodies (document_id, body_text, body_rich_json, format, rich_stale, updated_at)
           VALUES (?, ?, ?, ?, 0, ?)`,
        )
        .run(input.id, input.text, input.richJson ?? null, format, now);
    });
    return {
      ...summary,
      body: {
        documentId: input.id,
        text: input.text,
        richJson: input.richJson ?? null,
        format,
        richStale: false,
        updatedAt: now,
      },
    };
  }

  async createDocument(input: NewDocumentInput): Promise<DocumentRecord> {
    const now = nowMs();
    const id = newId();
    const summary: DocumentSummary = {
      id,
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
    this.tx(() => {
      this.conn
        .prepare(
          `INSERT INTO documents (id, workspace_id, folder_id, title, editor_type, language, rev, body_state,
             is_favorite, is_pinned, last_opened_at, created_at, updated_at, deleted_at)
           VALUES (?, ?, NULL, ?, ?, NULL, 1, 'clean', 0, 0, ?, ?, ?, NULL)`,
        )
        .run(id, input.workspaceId, summary.title, summary.editorType, now, now, now);
      this.enqueue('document', id, 'upsert', null, { workspaceId: input.workspaceId });
      this.conn
        .prepare(
          `INSERT INTO document_bodies (document_id, body_text, body_rich_json, format, rich_stale, updated_at)
           VALUES (?, '', NULL, 'text', 0, ?)`,
        )
        .run(id, now);
    });
    return {
      ...summary,
      body: { documentId: id, text: '', richJson: null, format: 'text', richStale: false, updatedAt: now },
    };
  }

  async getDocument(id: string): Promise<DocumentRecord | null> {
    const doc = this.conn.prepare('SELECT * FROM documents WHERE id = ?').get(id) as Row | undefined;
    if (!doc) return null;
    const body = this.conn
      .prepare('SELECT * FROM document_bodies WHERE document_id = ?')
      .get(id) as Row | undefined;
    return {
      ...asSummary(doc),
      body: body
        ? {
            documentId: id,
            text: (body.body_text as string | null) ?? null,
            richJson: (body.body_rich_json as string | null) ?? null,
            format: String(body.format) as 'text' | 'rich',
            richStale: bool(body.rich_stale),
            updatedAt: Number(body.updated_at),
          }
        : null,
    };
  }

  async listDocuments(workspaceId: string): Promise<DocumentSummary[]> {
    const rows = this.conn
      .prepare(
        'SELECT * FROM documents WHERE workspace_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC, id DESC',
      )
      .all(workspaceId) as Row[];
    return rows.map(asSummary);
  }

  async saveBody(documentId: string, body: BodyInput, expectedRev: number): Promise<DocumentRecord> {
    const now = nowMs();
    this.tx(() => {
      const current = this.conn.prepare('SELECT rev FROM documents WHERE id = ?').get(documentId) as
        | { rev: number }
        | undefined;
      if (!current) throw new Error(`document not found: ${documentId}`);
      if (Number(current.rev) !== expectedRev) {
        throw new RevConflictError(documentId, expectedRev, Number(current.rev));
      }
      this.conn
        .prepare(
          `INSERT INTO document_bodies (document_id, body_text, body_rich_json, format, rich_stale, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(document_id) DO UPDATE SET
             body_text = excluded.body_text,
             body_rich_json = excluded.body_rich_json,
             format = excluded.format,
             rich_stale = excluded.rich_stale,
             updated_at = excluded.updated_at`,
        )
        .run(documentId, body.text, body.richJson ?? null, body.format, int(body.richStale ?? false), now);
      this.conn
        .prepare("UPDATE documents SET rev = rev + 1, updated_at = ?, body_state = 'clean' WHERE id = ?")
        .run(now, documentId);
    });
    // Only after the write commits: a rejected save must leave no queue entry.
    this.enqueue('document_body', documentId, 'upsert', expectedRev, {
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
    this.enqueue('document', id, 'upsert', null, { title });
    const now = nowMs();
    this.conn.prepare('UPDATE documents SET title = ?, updated_at = ? WHERE id = ?').run(title, now, id);
    const row = this.conn.prepare('SELECT * FROM documents WHERE id = ?').get(id) as Row | undefined;
    if (!row) throw new Error(`document not found: ${id}`);
    return asSummary(row);
  }

  async getActiveSession(): Promise<Session> {
    const row = this.conn.prepare('SELECT * FROM open_sessions WHERE is_active = 1').get() as Row | undefined;
    if (row) return asSession(row);
    const now = nowMs();
    const session: Session = {
      id: newId(),
      name: 'session',
      isActive: true,
      windowJson: '{}',
      createdAt: now,
      updatedAt: now,
    };
    this.conn
      .prepare(
        `INSERT INTO open_sessions (id, name, is_active, window_json, created_at, updated_at)
         VALUES (?, ?, 1, '{}', ?, ?)`,
      )
      .run(session.id, session.name, now, now);
    return session;
  }

  async listTabs(sessionId: string): Promise<Tab[]> {
    const rows = this.conn
      .prepare('SELECT * FROM tabs WHERE session_id = ? ORDER BY pinned DESC, position ASC')
      .all(sessionId) as Row[];
    return rows.map(asTab);
  }

  async upsertTab(input: TabInput): Promise<Tab> {
    const now = nowMs();
    const existing = input.id
      ? (this.conn.prepare('SELECT * FROM tabs WHERE id = ?').get(input.id) as Row | undefined)
      : undefined;
    const last = this.conn
      .prepare('SELECT position FROM tabs WHERE session_id = ? ORDER BY position DESC LIMIT 1')
      .get(input.sessionId) as { position: string } | undefined;
    const tab: Tab = existing
      ? { ...asTab(existing), ...input, updatedAt: now } as Tab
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
    this.conn
      .prepare(
        `INSERT INTO tabs (id, session_id, document_id, group_id, position, pinned, editor_type, cursor_json,
           scroll_top, dirty, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           group_id = excluded.group_id,
           position = excluded.position,
           pinned = excluded.pinned,
           editor_type = excluded.editor_type,
           cursor_json = excluded.cursor_json,
           scroll_top = excluded.scroll_top,
           dirty = excluded.dirty,
           updated_at = excluded.updated_at`,
      )
      .run(
        tab.id,
        tab.sessionId,
        tab.documentId,
        tab.groupId,
        tab.position,
        int(tab.pinned),
        tab.editorType,
        tab.cursorJson,
        tab.scrollTop,
        int(tab.dirty),
        tab.createdAt,
        tab.updatedAt,
      );
    return tab;
  }

  async deleteTab(id: string): Promise<void> {
    this.conn.prepare('DELETE FROM tabs WHERE id = ?').run(id);
  }

  async createGroup(input: NewGroupInput): Promise<TabGroup> {
    const now = nowMs();
    return this.tx(() => {
      if (input.isDefault) {
        const clash = this.conn
          .prepare(
            `SELECT id FROM tab_groups
             WHERE is_default = 1 AND deleted_at IS NULL
               AND COALESCE(workspace_id,'') = COALESCE(?,'')`,
          )
          .get(input.workspaceId) as Row | undefined;
        if (clash) throw new GroupDefaultConflictError(input.workspaceId);
      }
      const last = this.conn
        .prepare(
          `SELECT position FROM tab_groups
           WHERE deleted_at IS NULL AND COALESCE(workspace_id,'') = COALESCE(?,'')
           ORDER BY position DESC LIMIT 1`,
        )
        .get(input.workspaceId) as { position: string } | undefined;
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
      this.conn
        .prepare(
          `INSERT INTO tab_groups (id, workspace_id, name, color_hex, color_token, icon, position, collapsed,
             pinned, is_default, created_at, updated_at, deleted_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, NULL)`,
        )
        .run(
          group.id,
          group.workspaceId,
          group.name,
          group.colorHex,
          group.colorToken,
          group.icon,
          group.position,
          int(group.isDefault),
          now,
          now,
        );
      return group;
    });
  }

  async updateGroup(id: string, patch: GroupPatch): Promise<TabGroup> {
    const now = nowMs();
    return this.tx(() => {
      const row = this.conn.prepare('SELECT * FROM tab_groups WHERE id = ?').get(id) as Row | undefined;
      if (!row) throw new Error(`group not found: ${id}`);
      const current = asGroup(row);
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
      this.conn
        .prepare(
          `UPDATE tab_groups SET name = ?, color_hex = ?, color_token = ?, icon = ?, position = ?,
             collapsed = ?, pinned = ?, updated_at = ? WHERE id = ?`,
        )
        .run(
          next.name,
          next.colorHex,
          next.colorToken,
          next.icon,
          next.position,
          int(next.collapsed),
          int(next.pinned),
          now,
          id,
        );
      return next;
    });
  }

  async listGroups(workspaceId: string | null): Promise<TabGroup[]> {
    const rows = this.conn
      .prepare(
        `SELECT * FROM tab_groups
         WHERE deleted_at IS NULL AND COALESCE(workspace_id,'') = COALESCE(?,'')
         ORDER BY position`,
      )
      .all(workspaceId) as Row[];
    return rows.map(asGroup);
  }

  async deleteGroup(id: string): Promise<void> {
    this.conn.prepare('DELETE FROM tab_groups WHERE id = ?').run(id);
  }

  async getPreference<T = unknown>(key: string): Promise<T | null> {
    const row = this.conn.prepare('SELECT value_json FROM user_preferences WHERE key = ?').get(key) as
      | { value_json: string }
      | undefined;
    return row ? (JSON.parse(row.value_json) as T) : null;
  }

  async setPreference(key: string, value: unknown): Promise<void> {
    this.conn
      .prepare(
        `INSERT INTO user_preferences (key, value_json, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
      )
      .run(key, JSON.stringify(value ?? null), nowMs());
  }

  async ensureSyncDevice(input: { name: string; platform: 'web' | 'windows' }): Promise<SyncDevice> {
    const existing = this.conn.prepare('SELECT * FROM sync_devices ORDER BY created_at LIMIT 1').get() as Row | undefined;
    if (existing) {
      this.deviceId = String(existing.id);
      return {
        id: String(existing.id),
        name: String(existing.name),
        platform: String(existing.platform) as SyncDevice['platform'],
        lastSeenAt: existing.last_seen_at === null || existing.last_seen_at === undefined ? null : Number(existing.last_seen_at),
        createdAt: Number(existing.created_at),
      };
    }
    const device: SyncDevice = {
      id: newId(),
      name: input.name,
      platform: input.platform,
      lastSeenAt: nowMs(),
      createdAt: nowMs(),
    };
    this.conn
      .prepare('INSERT INTO sync_devices (id, name, platform, last_seen_at, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(device.id, device.name, device.platform, device.lastSeenAt, device.createdAt);
    this.deviceId = device.id;
    return device;
  }

  /** Called from every mutation, inside the same transaction as the change. */
  private enqueue(
    entity: SyncEntity,
    entityId: string,
    op: 'upsert' | 'delete',
    baseRev: number | null = null,
    payload: unknown = null,
  ): void {
    if (!this.deviceId) return;
    this.conn
      .prepare(
        `INSERT INTO sync_operations (id, device_id, entity, entity_id, op, base_rev, payload_json, status, error, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', NULL, ?)`,
      )
      .run(newId(), this.deviceId, entity, entityId, op, baseRev, payload === null ? null : JSON.stringify(payload), nowMs());
  }

  async enqueueSyncOperation(input: {
    entity: SyncEntity;
    entityId: string;
    op: 'upsert' | 'delete';
    baseRev?: number | null;
    payload?: unknown;
  }): Promise<SyncOperation> {
    const id = newId();
    const now = nowMs();
    if (!this.deviceId) throw new Error('no sync device registered');
    this.conn
      .prepare(
        `INSERT INTO sync_operations (id, device_id, entity, entity_id, op, base_rev, payload_json, status, error, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', NULL, ?)`,
      )
      .run(
        id,
        this.deviceId,
        input.entity,
        input.entityId,
        input.op,
        input.baseRev ?? null,
        input.payload === undefined ? null : JSON.stringify(input.payload),
        now,
      );
    return {
      id,
      deviceId: this.deviceId,
      entity: input.entity,
      entityId: input.entityId,
      op: input.op,
      baseRev: input.baseRev ?? null,
      payloadJson: input.payload === undefined ? null : JSON.stringify(input.payload),
      status: 'pending',
      error: null,
      createdAt: now,
    };
  }

  async listSyncOperations(status?: SyncOperationStatus): Promise<SyncOperation[]> {
    const rows = (
      status
        ? this.conn.prepare('SELECT * FROM sync_operations WHERE status = ? ORDER BY created_at, id').all(status)
        : this.conn.prepare('SELECT * FROM sync_operations ORDER BY created_at, id').all()
    ) as Row[];
    return rows.map((row) => ({
      id: String(row.id),
      deviceId: String(row.device_id),
      entity: String(row.entity) as SyncEntity,
      entityId: String(row.entity_id),
      op: String(row.op) as 'upsert' | 'delete',
      baseRev: row.base_rev === null || row.base_rev === undefined ? null : Number(row.base_rev),
      payloadJson: (row.payload_json as string | null) ?? null,
      status: String(row.status) as SyncOperationStatus,
      error: (row.error as string | null) ?? null,
      createdAt: Number(row.created_at),
    }));
  }

  async markSyncOperation(id: string, status: SyncOperationStatus, error: string | null = null): Promise<void> {
    this.conn.prepare('UPDATE sync_operations SET status = ?, error = ? WHERE id = ?').run(status, error, id);
  }

  async countPendingSyncOperations(): Promise<number> {
    const row = this.conn
      .prepare("SELECT COUNT(*) AS n FROM sync_operations WHERE status IN ('pending','failed')")
      .get() as Row | undefined;
    return Number(row?.n ?? 0);
  }

  async writeJournal(entry: JournalEntry): Promise<void> {
    // The journal from the Phase 0 schema is append-only: one row per write,
    // read back as the newest row per document.
    const next = this.conn
      .prepare('SELECT COALESCE(MAX(seq), 0) + 1 AS seq FROM edit_journal WHERE document_id = ?')
      .get(entry.documentId) as Row | undefined;
    this.conn
      .prepare(
        `INSERT INTO edit_journal (document_id, seq, body_text, body_rich_json, format, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(entry.documentId, Number(next?.seq ?? 1), entry.text, entry.richJson, entry.format, entry.updatedAt);
  }

  async listJournal(): Promise<JournalEntry[]> {
    const rows = this.conn
      .prepare(
        `SELECT e.* FROM edit_journal e
         WHERE e.seq = (SELECT MAX(x.seq) FROM edit_journal x WHERE x.document_id = e.document_id)
         ORDER BY e.created_at DESC`,
      )
      .all() as Row[];
    return rows.map((row) => ({
      documentId: String(row.document_id),
      text: String(row.body_text ?? ''),
      richJson: (row.body_rich_json as string | null) ?? null,
      format: String(row.format) as JournalEntry['format'],
      updatedAt: Number(row.created_at),
    }));
  }

  async clearJournal(documentId: string): Promise<void> {
    this.conn.prepare('DELETE FROM edit_journal WHERE document_id = ?').run(documentId);
  }

  async addAttachment(input: NewAttachmentInput): Promise<Attachment> {
    const db = this.conn;
    const bytes = input.bytes;
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const id = newId();
    const now = nowMs();
    const record: Attachment = {
      id,
      documentId: input.documentId,
      filename: input.filename,
      mimeType: input.mimeType,
      byteSize: bytes.byteLength,
      sha256,
      storageKey: attachmentStorageKey(sha256, input.filename),
      createdAt: now,
    };
    db.exec('BEGIN');
    try {
      db.prepare(
        `INSERT INTO attachments (id, document_id, filename, mime_type, byte_size, sha256, storage_key, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(id, record.documentId, record.filename, record.mimeType, record.byteSize, sha256, record.storageKey, now, now);
      db.prepare('INSERT INTO attachment_bytes (attachment_id, bytes) VALUES (?, ?)').run(id, bytes);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    this.enqueue('attachment', id, 'upsert');
    return record;
  }

  async listAttachments(documentId: string): Promise<Attachment[]> {
    const rows = this.conn
      .prepare('SELECT * FROM attachments WHERE document_id = ? ORDER BY created_at ASC, id ASC')
      .all(documentId) as Row[];
    return rows.map((row) => ({
      id: String(row.id),
      documentId: String(row.document_id),
      filename: String(row.filename),
      mimeType: String(row.mime_type),
      byteSize: Number(row.byte_size),
      sha256: String(row.sha256),
      storageKey: String(row.storage_key),
      createdAt: Number(row.created_at),
    }));
  }

  async getAttachmentBytes(id: string): Promise<Uint8Array | null> {
    const row = this.conn.prepare('SELECT bytes FROM attachment_bytes WHERE attachment_id = ?').get(id) as
      | Row
      | undefined;
    const bytes = row?.bytes;
    if (bytes instanceof Uint8Array) return bytes;
    return null;
  }

  async deleteAttachment(id: string): Promise<void> {
    this.enqueue('attachment', id, 'delete');
    this.conn.prepare('DELETE FROM attachments WHERE id = ?').run(id);
  }

  async getDocumentPreferences(documentId: string): Promise<DocumentPreferences | null> {
    const row = this.conn
      .prepare('SELECT * FROM document_preferences WHERE document_id = ?')
      .get(documentId) as Row | undefined;
    return row ? asPreferences(row) : null;
  }

  async setDocumentPreferences(prefs: DocumentPreferences): Promise<void> {
    this.enqueue('document_preferences', prefs.documentId, 'upsert');
    this.conn
      .prepare(
        `INSERT INTO document_preferences (document_id, background_json, font_family, font_size_px, font_weight,
           font_color, heading_colors_json, line_height, letter_spacing_px, paragraph_spacing_px, text_align,
           editor_theme, word_wrap, custom_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(document_id) DO UPDATE SET
           background_json = excluded.background_json,
           font_family = excluded.font_family,
           font_size_px = excluded.font_size_px,
           font_weight = excluded.font_weight,
           font_color = excluded.font_color,
           line_height = excluded.line_height,
           letter_spacing_px = excluded.letter_spacing_px,
           paragraph_spacing_px = excluded.paragraph_spacing_px,
           text_align = excluded.text_align,
           editor_theme = excluded.editor_theme,
           word_wrap = excluded.word_wrap,
           custom_json = excluded.custom_json,
           updated_at = excluded.updated_at`,
      )
      .run(
        prefs.documentId,
        prefs.backgroundJson,
        prefs.fontFamily,
        prefs.fontSizePx,
        prefs.fontWeight,
        prefs.fontColor,
        prefs.lineHeight,
        prefs.letterSpacingPx,
        prefs.paragraphSpacingPx,
        prefs.textAlign,
        prefs.editorTheme,
        prefs.wordWrap === null ? null : int(prefs.wordWrap),
        prefs.customJson,
        prefs.updatedAt,
      );
  }
}
