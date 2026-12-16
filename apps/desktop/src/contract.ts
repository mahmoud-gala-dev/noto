import { z } from 'zod';

const EditorType = z.enum(['rich', 'code', 'plain']);

/**
 * The IPC allowlist. A method that is not a key here cannot be called from the
 * renderer, and its arguments are validated before they reach SQLite.
 */
export const storeSchemas = {
  init: z.tuple([]),
  close: z.tuple([]),
  listWorkspaces: z.tuple([]),
  ensureDefaultWorkspace: z.tuple([]),
  createWorkspace: z.tuple([z.object({ name: z.string().min(1).max(80) })]),
  renameWorkspace: z.tuple([z.string().min(1), z.string().min(1).max(80)]),
  deleteWorkspace: z.tuple([z.string().min(1)]),
  listFolders: z.tuple([z.string().min(1)]),
  createFolder: z.tuple([
    z.object({
      workspaceId: z.string().min(1),
      name: z.string().min(1).max(80),
      parentId: z.string().nullable().optional(),
    }),
  ]),
  renameFolder: z.tuple([z.string().min(1), z.string().min(1).max(80)]),
  moveFolder: z.tuple([z.string().min(1), z.string().nullable()]),
  deleteFolder: z.tuple([z.string().min(1)]),
  setDocumentFolder: z.tuple([z.string().min(1), z.string().nullable()]),
  createDocument: z.tuple([
    z.object({
      workspaceId: z.string().min(1),
      title: z.string().max(200).optional(),
      editorType: EditorType.optional(),
    }),
  ]),
  getDocument: z.tuple([z.string().min(1)]),
  listDocuments: z.tuple([z.string().min(1)]),
  saveBody: z.tuple([
    z.string().min(1),
    z.object({
      text: z.string(),
      richJson: z.string().nullable().optional(),
      format: z.enum(['text', 'rich']),
    }),
    z.number().int().nonnegative(),
  ]),
  renameDocument: z.tuple([z.string().min(1), z.string().max(200)]),
  getActiveSession: z.tuple([]),
  listTabs: z.tuple([z.string().min(1)]),
  upsertTab: z.tuple([
    z.object({
      id: z.string().optional(),
      sessionId: z.string().min(1),
      documentId: z.string().min(1),
      groupId: z.string().nullable().optional(),
      position: z.string().optional(),
      pinned: z.boolean().optional(),
      editorType: EditorType.optional(),
      cursorJson: z.string().nullable().optional(),
      scrollTop: z.number().optional(),
      dirty: z.boolean().optional(),
    }),
  ]),
  deleteTab: z.tuple([z.string().min(1)]),
  createGroup: z.tuple([
    z.object({
      workspaceId: z.string().nullable(),
      name: z.string().min(1).max(60),
      colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      colorToken: z.string().optional(),
      icon: z.string().nullable().optional(),
      isDefault: z.boolean().optional(),
    }),
  ]),
  updateGroup: z.tuple([
    z.string().min(1),
    z.object({
      name: z.string().min(1).max(60).optional(),
      colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
      colorToken: z.string().optional(),
      icon: z.string().nullable().optional(),
      position: z.string().optional(),
      collapsed: z.boolean().optional(),
      pinned: z.boolean().optional(),
    }),
  ]),
  listGroups: z.tuple([z.string().nullable()]),
  deleteGroup: z.tuple([z.string().min(1)]),
  getPreference: z.tuple([z.string().min(1)]),
  setPreference: z.tuple([z.string().min(1), z.unknown()]),
  ensureSyncDevice: z.tuple([z.object({ name: z.string().min(1).max(80), platform: z.enum(['web', 'windows']) })]),
  enqueueSyncOperation: z.tuple([
    z.object({
      entity: z.enum(['workspace', 'folder', 'document', 'document_body', 'document_preferences', 'tab_group', 'attachment']),
      entityId: z.string().min(1),
      op: z.enum(['upsert', 'delete']),
      baseRev: z.number().int().nonnegative().nullable().optional(),
      payload: z.unknown().optional(),
    }),
  ]),
  listSyncOperations: z.tuple([z.enum(['pending', 'sent', 'acked', 'failed']).nullable()]),
  markSyncOperation: z.tuple([
    z.string().min(1),
    z.enum(['pending', 'sent', 'acked', 'failed']),
    z.string().nullable(),
  ]),
  countPendingSyncOperations: z.tuple([]),
  writeJournal: z.tuple([
    z.object({
      documentId: z.string().min(1),
      text: z.string(),
      richJson: z.string().nullable(),
      format: EditorType,
      updatedAt: z.number(),
    }),
  ]),
  listJournal: z.tuple([]),
  clearJournal: z.tuple([z.string().min(1)]),
  addAttachment: z.tuple([
    z.object({
      documentId: z.string().min(1),
      filename: z.string().min(1).max(200),
      mimeType: z.string().min(1).max(100),
      bytes: z.instanceof(Uint8Array).refine((value) => value.byteLength <= 25 * 1024 * 1024, 'attachment too large'),
    }),
  ]),
  listAttachments: z.tuple([z.string().min(1)]),
  getAttachmentBytes: z.tuple([z.string().min(1)]),
  deleteAttachment: z.tuple([z.string().min(1)]),
  getDocumentPreferences: z.tuple([z.string().min(1)]),
  setDocumentPreferences: z.tuple([
    z.object({
      documentId: z.string().min(1),
      backgroundJson: z.string().nullable(),
      fontFamily: z.string().nullable(),
      fontSizePx: z.number().nullable(),
      fontColor: z.string().nullable(),
      lineHeight: z.number().nullable(),
      editorTheme: z.string().nullable(),
      wordWrap: z.boolean().nullable(),
      customJson: z.string(),
      updatedAt: z.number(),
    }),
  ]),
} as const;

export type StoreMethod = keyof typeof storeSchemas;
export const STORE_METHODS = Object.keys(storeSchemas) as StoreMethod[];
