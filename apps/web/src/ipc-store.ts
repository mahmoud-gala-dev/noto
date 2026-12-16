import type {
  Attachment,
  DocumentPreferences,
  DocumentRecord,
  DocumentSummary,
  Session,
  Tab,
  TabGroup,
  Workspace,
} from '@noto/shared-types';
import type {
  BodyInput,
  GroupPatch,
  NewAttachmentInput,
  NewDocumentInput,
  NewGroupInput,
  StorePort,
  TabInput,
} from '@noto/storage';

type Invoke = (method: string, args: unknown[]) => Promise<unknown>;

/**
 * Desktop renderer side of the store. Every call crosses the preload bridge,
 * where the main process validates the method against an allowlist and the
 * arguments against a schema before touching SQLite.
 */
export class IpcStore implements StorePort {
  readonly engine = 'sqlite' as const;

  constructor(private readonly invoke: Invoke) {}

  private call<T>(method: string, ...args: unknown[]): Promise<T> {
    return this.invoke(method, args) as Promise<T>;
  }

  async init(): Promise<void> {
    await this.call('init');
  }

  async close(): Promise<void> {
    await this.call('close');
  }

  listWorkspaces(): Promise<Workspace[]> {
    return this.call('listWorkspaces');
  }

  ensureDefaultWorkspace(): Promise<Workspace> {
    return this.call('ensureDefaultWorkspace');
  }

  createDocument(input: NewDocumentInput): Promise<DocumentRecord> {
    return this.call('createDocument', input);
  }

  getDocument(id: string): Promise<DocumentRecord | null> {
    return this.call('getDocument', id);
  }

  listDocuments(workspaceId: string): Promise<DocumentSummary[]> {
    return this.call('listDocuments', workspaceId);
  }

  saveBody(documentId: string, body: BodyInput, expectedRev: number): Promise<DocumentRecord> {
    return this.call('saveBody', documentId, body, expectedRev);
  }

  renameDocument(id: string, title: string): Promise<DocumentSummary> {
    return this.call('renameDocument', id, title);
  }

  getActiveSession(): Promise<Session> {
    return this.call('getActiveSession');
  }

  listTabs(sessionId: string): Promise<Tab[]> {
    return this.call('listTabs', sessionId);
  }

  upsertTab(tab: TabInput): Promise<Tab> {
    return this.call('upsertTab', tab);
  }

  deleteTab(id: string): Promise<void> {
    return this.call('deleteTab', id);
  }

  createGroup(input: NewGroupInput): Promise<TabGroup> {
    return this.call('createGroup', input);
  }

  updateGroup(id: string, patch: GroupPatch): Promise<TabGroup> {
    return this.call('updateGroup', id, patch);
  }

  listGroups(workspaceId: string | null): Promise<TabGroup[]> {
    return this.call('listGroups', workspaceId);
  }

  deleteGroup(id: string): Promise<void> {
    return this.call('deleteGroup', id);
  }

  getPreference<T = unknown>(key: string): Promise<T | null> {
    return this.call('getPreference', key);
  }

  setPreference(key: string, value: unknown): Promise<void> {
    return this.call('setPreference', key, value);
  }

  addAttachment(input: NewAttachmentInput): Promise<Attachment> {
    return this.call('addAttachment', input);
  }

  listAttachments(documentId: string): Promise<Attachment[]> {
    return this.call('listAttachments', documentId);
  }

  getAttachmentBytes(id: string): Promise<Uint8Array | null> {
    return this.call('getAttachmentBytes', id);
  }

  deleteAttachment(id: string): Promise<void> {
    return this.call('deleteAttachment', id);
  }

  getDocumentPreferences(documentId: string): Promise<DocumentPreferences | null> {
    return this.call('getDocumentPreferences', documentId);
  }

  setDocumentPreferences(prefs: DocumentPreferences): Promise<void> {
    return this.call('setDocumentPreferences', prefs);
  }
}
