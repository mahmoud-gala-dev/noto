import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { StorePort } from '@noto/storage';
import { GroupDefaultConflictError, RevConflictError } from '@noto/storage';

export interface Harness {
  store: StorePort;
  reopen(): Promise<StorePort>;
  cleanup(): Promise<void>;
}

/**
 * One suite, run against every adapter. If the web build ever diverges from
 * the desktop build, this is where it shows up.
 */
export function runStoreConformance(label: string, create: () => Promise<Harness>): void {
  describe(`${label}: store conformance`, () => {
    let harness: Harness;
    let store: StorePort;

    beforeEach(async () => {
      harness = await create();
      store = harness.store;
      await store.init();
    });

    afterEach(async () => {
      await store.close();
      await harness.cleanup();
    });

    it('initialises twice without duplicating the workspace', async () => {
      const first = await store.ensureDefaultWorkspace();
      await store.init();
      const second = await store.ensureDefaultWorkspace();
      expect(second.id).toBe(first.id);
      expect(await store.listWorkspaces()).toHaveLength(1);
    });

    it('creates a document at revision 1 with an empty body', async () => {
      const workspace = await store.ensureDefaultWorkspace();
      const doc = await store.createDocument({ workspaceId: workspace.id, title: 'First' });
      expect(doc.id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
      expect(doc.rev).toBe(1);
      expect(doc.title).toBe('First');
      expect(doc.body?.text).toBe('');
      expect(Number.isInteger(doc.createdAt)).toBe(true);
    });

    it('adopts a document from another device without queueing it for upload', async () => {
      const workspace = await store.ensureDefaultWorkspace();
      const adopted = await store.adoptDocument({
        id: 'remote-doc-0000000000000001',
        workspaceId: workspace.id,
        title: 'From the other device',
        text: 'text that arrived',
      });
      expect(adopted.id).toBe('remote-doc-0000000000000001');
      const read = await store.getDocument('remote-doc-0000000000000001');
      expect(read?.body?.text).toBe('text that arrived');
      expect(read?.title).toBe('From the other device');
      const pending = await store.listSyncOperations('pending');
      expect(pending.some((operation) => operation.entityId === 'remote-doc-0000000000000001')).toBe(false);
    });

    it('adopting the same document twice keeps one copy and the first text', async () => {
      const workspace = await store.ensureDefaultWorkspace();
      await store.adoptDocument({ id: 'remote-doc-0000000000000002', workspaceId: workspace.id, text: 'first text' });
      await store.adoptDocument({ id: 'remote-doc-0000000000000002', workspaceId: workspace.id, text: 'second text' });
      const all = await store.listDocuments(workspace.id);
      expect(all.filter((doc) => doc.id === 'remote-doc-0000000000000002')).toHaveLength(1);
      const read = await store.getDocument('remote-doc-0000000000000002');
      expect(read?.body?.text).toBe('first text');
    });

    it('saves a body and bumps the revision', async () => {
      const workspace = await store.ensureDefaultWorkspace();
      const doc = await store.createDocument({ workspaceId: workspace.id });
      const saved = await store.saveBody(doc.id, { text: 'hello نوتو', format: 'text' }, doc.rev);
      expect(saved.rev).toBe(2);
      expect(saved.body?.text).toBe('hello نوتو');
      const reloaded = await store.getDocument(doc.id);
      expect(reloaded?.body?.text).toBe('hello نوتو');
      expect(reloaded?.rev).toBe(2);
    });

    it('rejects a save built on a stale revision and keeps the stored text', async () => {
      const workspace = await store.ensureDefaultWorkspace();
      const doc = await store.createDocument({ workspaceId: workspace.id });
      const saved = await store.saveBody(doc.id, { text: 'first', format: 'text' }, doc.rev);
      await expect(
        store.saveBody(doc.id, { text: 'stale write', format: 'text' }, doc.rev),
      ).rejects.toBeInstanceOf(RevConflictError);
      const reloaded = await store.getDocument(doc.id);
      expect(reloaded?.body?.text).toBe('first');
      expect(reloaded?.rev).toBe(saved.rev);
    });

    it('renames a document without touching its body or revision', async () => {
      const workspace = await store.ensureDefaultWorkspace();
      const doc = await store.createDocument({ workspaceId: workspace.id, title: 'Old' });
      const saved = await store.saveBody(doc.id, { text: 'body', format: 'text' }, doc.rev);
      const renamed = await store.renameDocument(doc.id, 'New');
      expect(renamed.title).toBe('New');
      expect(renamed.rev).toBe(saved.rev);
      const reloaded = await store.getDocument(doc.id);
      expect(reloaded?.title).toBe('New');
      expect(reloaded?.body?.text).toBe('body');
    });

    it('stores both representations of a document and the stale flag', async () => {
      const workspace = await store.ensureDefaultWorkspace();
      const doc = await store.createDocument({ workspaceId: workspace.id });
      const richJson = JSON.stringify({
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'hello', marks: [{ type: 'bold' }] }] }],
      });
      const saved = await store.saveBody(
        doc.id,
        { text: '**hello**', richJson, format: 'rich' },
        doc.rev,
      );
      expect(saved.body?.format).toBe('rich');
      expect(saved.body?.richJson).toBe(richJson);
      expect(saved.body?.richStale).toBe(false);

      const stale = await store.saveBody(
        doc.id,
        { text: '**hello** plus an edit', richJson, format: 'text', richStale: true },
        saved.rev,
      );
      expect(stale.body?.format).toBe('text');
      expect(stale.body?.richStale).toBe(true);
      expect(stale.body?.text).toBe('**hello** plus an edit');
      expect(stale.body?.richJson).toBe(richJson);
    });

    it('keeps a saved body after reopening the store', async () => {
      const workspace = await store.ensureDefaultWorkspace();
      const doc = await store.createDocument({ workspaceId: workspace.id });
      await store.saveBody(doc.id, { text: 'persisted across restart', format: 'text' }, doc.rev);
      await store.close();
      store = await harness.reopen();
      await store.init();
      const reloaded = await store.getDocument(doc.id);
      expect(reloaded?.body?.text).toBe('persisted across restart');
      expect(reloaded?.rev).toBe(2);
    });

    it('lists documents for a workspace newest first', async () => {
      const workspace = await store.ensureDefaultWorkspace();
      const a = await store.createDocument({ workspaceId: workspace.id, title: 'A' });
      const b = await store.createDocument({ workspaceId: workspace.id, title: 'B' });
      await store.saveBody(b.id, { text: 'b', format: 'text' }, b.rev);
      const list = await store.listDocuments(workspace.id);
      expect(list.map((d) => d.id)).toEqual([b.id, a.id]);
    });

    it('opens one active session and reuses it', async () => {
      const first = await store.getActiveSession();
      const second = await store.getActiveSession();
      expect(second.id).toBe(first.id);
      expect(first.isActive).toBe(true);
    });

    it('adds tabs in order and lists them by position', async () => {
      const workspace = await store.ensureDefaultWorkspace();
      const session = await store.getActiveSession();
      const docA = await store.createDocument({ workspaceId: workspace.id, title: 'A' });
      const docB = await store.createDocument({ workspaceId: workspace.id, title: 'B' });
      await store.upsertTab({ sessionId: session.id, documentId: docA.id });
      await store.upsertTab({ sessionId: session.id, documentId: docB.id });
      const tabs = await store.listTabs(session.id);
      expect(tabs).toHaveLength(2);
      expect(tabs.map((t) => t.documentId)).toEqual([docA.id, docB.id]);
      expect(tabs[0]!.position < tabs[1]!.position).toBe(true);
    });

    it('updates a tab in place instead of duplicating it', async () => {
      const workspace = await store.ensureDefaultWorkspace();
      const session = await store.getActiveSession();
      const doc = await store.createDocument({ workspaceId: workspace.id });
      const tab = await store.upsertTab({ sessionId: session.id, documentId: doc.id });
      const group = await store.createGroup({ workspaceId: workspace.id, name: 'Work', colorHex: '#2563eb' });
      const moved = await store.upsertTab({ ...tab, groupId: group.id });
      const tabs = await store.listTabs(session.id);
      expect(tabs).toHaveLength(1);
      expect(moved.groupId).toBe(group.id);
    });

    it('deletes a tab but keeps its document', async () => {
      const workspace = await store.ensureDefaultWorkspace();
      const session = await store.getActiveSession();
      const doc = await store.createDocument({ workspaceId: workspace.id });
      const tab = await store.upsertTab({ sessionId: session.id, documentId: doc.id });
      await store.deleteTab(tab.id);
      expect(await store.listTabs(session.id)).toHaveLength(0);
      expect(await store.getDocument(doc.id)).not.toBeNull();
    });

    it('allows one default group per workspace', async () => {
      const workspace = await store.ensureDefaultWorkspace();
      await store.createGroup({
        workspaceId: workspace.id,
        name: 'Default',
        colorHex: '#2563eb',
        isDefault: true,
      });
      await expect(
        store.createGroup({ workspaceId: workspace.id, name: 'Second', colorHex: '#15803d', isDefault: true }),
      ).rejects.toBeInstanceOf(GroupDefaultConflictError);
      expect(await store.listGroups(workspace.id)).toHaveLength(1);
    });

    it('ungroups tabs and keeps documents when a group is deleted', async () => {
      const workspace = await store.ensureDefaultWorkspace();
      const session = await store.getActiveSession();
      const doc = await store.createDocument({ workspaceId: workspace.id });
      const group = await store.createGroup({ workspaceId: workspace.id, name: 'Temp', colorHex: '#b91c1c' });
      const tab = await store.upsertTab({ sessionId: session.id, documentId: doc.id, groupId: group.id });
      await store.deleteGroup(group.id);
      const tabs = await store.listTabs(session.id);
      expect(tabs).toHaveLength(1);
      expect(tabs[0]!.id).toBe(tab.id);
      expect(tabs[0]!.groupId).toBeNull();
      expect(await store.getDocument(doc.id)).not.toBeNull();
    });

    it('updates a group in place and keeps its tabs attached', async () => {
      const workspace = await store.ensureDefaultWorkspace();
      const session = await store.getActiveSession();
      const doc = await store.createDocument({ workspaceId: workspace.id });
      const group = await store.createGroup({ workspaceId: workspace.id, name: 'Work', colorHex: '#2563eb' });
      const tab = await store.upsertTab({ sessionId: session.id, documentId: doc.id, groupId: group.id });
      const updated = await store.updateGroup(group.id, {
        name: 'Deep work',
        colorHex: '#7c3aed',
        colorToken: 'purple',
        icon: 'briefcase',
        collapsed: true,
      });
      expect(updated.name).toBe('Deep work');
      expect(updated.colorHex).toBe('#7c3aed');
      expect(updated.icon).toBe('briefcase');
      expect(updated.collapsed).toBe(true);
      const groups = await store.listGroups(workspace.id);
      expect(groups).toHaveLength(1);
      expect(groups[0]!.name).toBe('Deep work');
      const tabs = await store.listTabs(session.id);
      expect(tabs[0]!.id).toBe(tab.id);
      expect(tabs[0]!.groupId).toBe(group.id);
    });

    it('round-trips a user preference and returns null for a missing key', async () => {
      expect(await store.getPreference('theme')).toBeNull();
      await store.setPreference('theme', { mode: 'dark', accent: '#2563eb' });
      expect(await store.getPreference('theme')).toEqual({ mode: 'dark', accent: '#2563eb' });
      await store.setPreference('theme', { mode: 'light' });
      expect(await store.getPreference('theme')).toEqual({ mode: 'light' });
    });

    it('keeps workspaces and folders apart, and refuses a folder inside itself', async () => {
      const personal = await store.ensureDefaultWorkspace();
      const work = await store.createWorkspace({ name: 'Work' });
      expect((await store.listWorkspaces()).map((item) => item.name)).toContain('Work');
      expect((await store.renameWorkspace(work.id, 'Job')).name).toBe('Job');

      const clients = await store.createFolder({ workspaceId: work.id, name: 'Clients' });
      const acme = await store.createFolder({ workspaceId: work.id, name: 'Acme', parentId: clients.id });
      expect((await store.listFolders(work.id)).map((folder) => folder.name)).toEqual(['Clients', 'Acme']);
      expect(await store.listFolders(personal.id)).toEqual([]);

      await expect(store.moveFolder(clients.id, acme.id)).rejects.toThrow();

      const doc = await store.createDocument({ workspaceId: work.id });
      expect((await store.setDocumentFolder(doc.id, clients.id)).folderId).toBe(clients.id);

      // Deleting a folder keeps its documents and unparents them.
      await store.deleteFolder(clients.id);
      expect((await store.listFolders(work.id)).map((folder) => folder.name)).toEqual(['Acme']);
      expect((await store.getDocument(doc.id))?.folderId ?? null).toBeNull();

      // Deleting a workspace stops offering it and leaves its documents alone.
      await store.deleteWorkspace(work.id);
      expect((await store.listWorkspaces()).map((item) => item.name)).toEqual([personal.name]);
      expect(await store.getDocument(doc.id)).not.toBeNull();
    });

    it('queues a sync operation for each change, and none for a rejected one', async () => {
      const device = await store.ensureSyncDevice({ name: 'Test device', platform: 'web' });
      const workspace = await store.ensureDefaultWorkspace();
      const doc = await store.createDocument({ workspaceId: workspace.id });
      await store.saveBody(doc.id, { text: 'hello', format: 'text' }, 1);

      const operations = (await store.listSyncOperations()).filter((operation) => operation.entityId === doc.id);
      expect(operations.some((operation) => operation.entity === 'document' && operation.op === 'upsert')).toBe(true);
      const bodyOperation = operations.find((operation) => operation.entity === 'document_body');
      expect(bodyOperation?.baseRev).toBe(1);
      expect(bodyOperation?.deviceId).toBe(device.id);
      expect(bodyOperation?.status).toBe('pending');

      const queued = (await store.listSyncOperations()).length;
      await expect(store.saveBody(doc.id, { text: 'stale', format: 'text' }, 1)).rejects.toThrow();
      expect((await store.listSyncOperations()).length).toBe(queued);

      const pending = await store.listSyncOperations('pending');
      expect(pending.length).toBeGreaterThan(0);
      const before = await store.countPendingSyncOperations();
      await store.markSyncOperation(pending[0]?.id ?? '', 'acked');
      expect(await store.countPendingSyncOperations()).toBe(before - 1);
      await store.markSyncOperation(pending[1]?.id ?? '', 'failed', 'offline');
      expect((await store.listSyncOperations('failed')).some((operation) => operation.error === 'offline')).toBe(true);
    });

    it('keeps a journal entry until the save that clears it', async () => {
      const workspace = await store.ensureDefaultWorkspace();
      const doc = await store.createDocument({ workspaceId: workspace.id });
      await store.writeJournal({
        documentId: doc.id,
        text: 'typed but not saved',
        richJson: null,
        format: 'text',
        updatedAt: 10,
      });
      const journal = await store.listJournal();
      expect(journal.find((entry) => entry.documentId === doc.id)?.text).toBe('typed but not saved');
      await store.writeJournal({
        documentId: doc.id,
        text: 'typed a little more',
        richJson: null,
        format: 'text',
        updatedAt: 20,
      });
      expect((await store.listJournal()).filter((entry) => entry.documentId === doc.id)).toHaveLength(1);
      await store.clearJournal(doc.id);
      expect((await store.listJournal()).find((entry) => entry.documentId === doc.id)).toBeUndefined();
    });

    it('stores attachment bytes and metadata, and deletes both', async () => {
      const workspace = await store.ensureDefaultWorkspace();
      const doc = await store.createDocument({ workspaceId: workspace.id });
      const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
      const attachment = await store.addAttachment({
        documentId: doc.id,
        filename: 'shot.png',
        mimeType: 'image/png',
        bytes,
      });
      expect(attachment.byteSize).toBe(bytes.byteLength);
      expect(attachment.sha256).toHaveLength(64);
      expect(attachment.storageKey.startsWith(attachment.sha256)).toBe(true);

      const listed = await store.listAttachments(doc.id);
      expect(listed.map((item) => item.filename)).toEqual(['shot.png']);
      const stored = await store.getAttachmentBytes(attachment.id);
      expect(Array.from(stored ?? [])).toEqual(Array.from(bytes));

      const again = await store.addAttachment({ documentId: doc.id, filename: 'copy.png', mimeType: 'image/png', bytes });
      expect(again.sha256).toBe(attachment.sha256);
      expect((await store.listAttachments(doc.id)).length).toBe(2);

      await store.deleteAttachment(attachment.id);
      expect((await store.listAttachments(doc.id)).map((item) => item.filename)).toEqual(['copy.png']);
      expect(await store.getAttachmentBytes(attachment.id)).toBeNull();
    });

    it('round-trips document preferences', async () => {
      const workspace = await store.ensureDefaultWorkspace();
      const doc = await store.createDocument({ workspaceId: workspace.id });
      expect(await store.getDocumentPreferences(doc.id)).toBeNull();
      await store.setDocumentPreferences({
        documentId: doc.id,
        backgroundJson: JSON.stringify({ kind: 'preset', presetId: 'sand', opacity: 1 }),
        fontFamily: 'Cairo',
        fontSizePx: 17,
        fontWeight: 600,
        fontColor: '#222222',
        lineHeight: 1.7,
        letterSpacingPx: 0.4,
        paragraphSpacingPx: 12,
        textAlign: 'center',
        editorTheme: null,
        wordWrap: true,
        customJson: '{}',
        updatedAt: 1,
      });
      const prefs = await store.getDocumentPreferences(doc.id);
      expect(prefs?.fontFamily).toBe('Cairo');
      expect(prefs?.fontSizePx).toBe(17);
      expect(prefs?.fontWeight).toBe(600);
      expect(prefs?.letterSpacingPx).toBe(0.4);
      expect(prefs?.paragraphSpacingPx).toBe(12);
      expect(prefs?.textAlign).toBe('center');
      expect(prefs?.wordWrap).toBe(true);
      expect(JSON.parse(prefs?.backgroundJson ?? '{}')).toEqual({
        kind: 'preset',
        presetId: 'sand',
        opacity: 1,
      });
    });
  });
}
