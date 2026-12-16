import { useState } from 'react';
import type { Translator } from '@noto/i18n';
import type { DocumentSummary, Folder, Workspace } from '@noto/shared-types';

export interface LibraryPanelProps {
  t: Translator;
  workspaces: Workspace[];
  activeWorkspaceId: string | null;
  folders: Folder[];
  documents: DocumentSummary[];
  activeDocumentId: string | null;
  onSwitchWorkspace: (id: string) => void;
  onCreateWorkspace: (name: string) => void;
  onRenameWorkspace: (id: string, name: string) => void;
  onDeleteWorkspace: (id: string) => void;
  onCreateFolder: (name: string, parentId: string | null) => void;
  onRenameFolder: (id: string, name: string) => void;
  onDeleteFolder: (id: string) => void;
  onOpenDocument: (id: string) => void;
  onMoveDocument: (documentId: string, folderId: string | null) => void;
  onClose: () => void;
}

const depthOf = (folder: Folder, byId: Map<string, Folder>): number => {
  let depth = 0;
  let cursor = folder.parentId;
  while (cursor && depth < 8) {
    depth += 1;
    cursor = byId.get(cursor)?.parentId ?? null;
  }
  return depth;
};

/**
 * Workspaces, folders and the documents inside them. One panel, because they
 * are one tree: a document is found by its workspace and its folder, not by
 * remembering where it was.
 */
export function LibraryPanel(props: LibraryPanelProps) {
  const { t, workspaces, folders, documents, activeWorkspaceId } = props;
  const [newWorkspace, setNewWorkspace] = useState('');
  const [newFolder, setNewFolder] = useState('');
  const [renaming, setRenaming] = useState<{ id: string; name: string; kind: 'workspace' | 'folder' } | null>(null);

  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const sorted = [...folders].sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : 0));
  const groups: { folder: Folder | null; docs: DocumentSummary[] }[] = [
    { folder: null, docs: documents.filter((doc) => !doc.folderId) },
    ...sorted.map((folder) => ({ folder, docs: documents.filter((doc) => doc.folderId === folder.id) })),
  ];

  return (
    <aside className="noto-appearance noto-library" role="dialog" aria-label={t('library.title')}>
      <header className="noto-appearance-head">
        <h2>{t('library.title')}</h2>
        <button type="button" className="noto-appearance-close" onClick={props.onClose} aria-label={t('appearance.done')}>
          &#215;
        </button>
      </header>

      <div className="noto-appearance-body">
        <section className="noto-appearance-section">
          <h3>{t('library.workspaces')}</h3>
          <ul className="noto-library-list">
            {workspaces.map((workspace) => (
              <li
                key={workspace.id}
                className={`noto-library-row ${workspace.id === activeWorkspaceId ? 'is-active' : ''}`}
                data-workspace-id={workspace.id}
              >
                {renaming?.id === workspace.id && renaming.kind === 'workspace' ? (
                  <input
                    className="noto-library-input"
                    value={renaming.name}
                    autoFocus
                    onChange={(event) => setRenaming({ ...renaming, name: event.target.value })}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        props.onRenameWorkspace(workspace.id, renaming.name);
                        setRenaming(null);
                      }
                      if (event.key === 'Escape') setRenaming(null);
                    }}
                  />
                ) : (
                  <button type="button" className="noto-library-name" onClick={() => props.onSwitchWorkspace(workspace.id)}>
                    {workspace.name}
                  </button>
                )}
                <button
                  type="button"
                  className="noto-attachment-action"
                  title={t('action.rename')}
                  onClick={() => setRenaming({ id: workspace.id, name: workspace.name, kind: 'workspace' })}
                >
                  {t('action.rename')}
                </button>
                {workspaces.length > 1 && (
                  <button
                    type="button"
                    className="noto-attachment-action is-danger"
                    title={t('library.deleteWorkspace')}
                    onClick={() => props.onDeleteWorkspace(workspace.id)}
                  >
                    &#215;
                  </button>
                )}
              </li>
            ))}
          </ul>
          <form
            className="noto-library-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (newWorkspace.trim()) {
                props.onCreateWorkspace(newWorkspace.trim());
                setNewWorkspace('');
              }
            }}
          >
            <input
              className="noto-library-input"
              value={newWorkspace}
              placeholder={t('library.newWorkspace')}
              aria-label={t('library.newWorkspace')}
              onChange={(event) => setNewWorkspace(event.target.value)}
            />
            <button type="submit" className="noto-attachment-action">
              {t('library.add')}
            </button>
          </form>
        </section>

        <section className="noto-appearance-section">
          <h3>{t('library.folders')}</h3>
          <ul className="noto-library-list">
            {sorted.map((folder) => (
              <li
                key={folder.id}
                className="noto-library-row"
                data-folder-id={folder.id}
                style={{ paddingInlineStart: `${8 + depthOf(folder, byId) * 12}px` }}
              >
                {renaming?.id === folder.id && renaming.kind === 'folder' ? (
                  <input
                    className="noto-library-input"
                    value={renaming.name}
                    autoFocus
                    onChange={(event) => setRenaming({ ...renaming, name: event.target.value })}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        props.onRenameFolder(folder.id, renaming.name);
                        setRenaming(null);
                      }
                      if (event.key === 'Escape') setRenaming(null);
                    }}
                  />
                ) : (
                  <span className="noto-library-name">{folder.name}</span>
                )}
                <button
                  type="button"
                  className="noto-attachment-action"
                  title={t('action.rename')}
                  onClick={() => setRenaming({ id: folder.id, name: folder.name, kind: 'folder' })}
                >
                  {t('action.rename')}
                </button>
                <button
                  type="button"
                  className="noto-attachment-action is-danger"
                  title={t('library.deleteFolder')}
                  onClick={() => props.onDeleteFolder(folder.id)}
                >
                  &#215;
                </button>
              </li>
            ))}
          </ul>
          <form
            className="noto-library-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (newFolder.trim()) {
                props.onCreateFolder(newFolder.trim(), null);
                setNewFolder('');
              }
            }}
          >
            <input
              className="noto-library-input"
              value={newFolder}
              placeholder={t('library.newFolder')}
              aria-label={t('library.newFolder')}
              onChange={(event) => setNewFolder(event.target.value)}
            />
            <button type="submit" className="noto-attachment-action">
              {t('library.add')}
            </button>
          </form>
        </section>

        <section className="noto-appearance-section">
          <h3>{t('library.documents')}</h3>
          {groups.map((group) => (
            <div key={group.folder?.id ?? 'loose'} className="noto-library-group">
              <div className="noto-library-group-name">{group.folder?.name ?? t('library.unfiled')}</div>
              {group.docs.length === 0 ? (
                <p className="noto-attachments-empty">{t('library.empty')}</p>
              ) : (
                <ul className="noto-library-list">
                  {group.docs.map((doc) => (
                    <li
                      key={doc.id}
                      className={`noto-library-row ${doc.id === props.activeDocumentId ? 'is-active' : ''}`}
                      data-document-id={doc.id}
                    >
                      <button type="button" className="noto-library-name" onClick={() => props.onOpenDocument(doc.id)}>
                        {doc.title || t('doc.untitled')}
                      </button>
                      <select
                        className="noto-appearance-select noto-library-move"
                        value={doc.folderId ?? ''}
                        aria-label={t('library.moveTo')}
                        onChange={(event) => props.onMoveDocument(doc.id, event.target.value || null)}
                      >
                        <option value="">{t('library.unfiled')}</option>
                        {sorted.map((folder) => (
                          <option key={folder.id} value={folder.id}>
                            {folder.name}
                          </option>
                        ))}
                      </select>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </section>
      </div>

      <footer className="noto-appearance-foot">
        <button type="button" className="noto-primary" onClick={props.onClose}>
          {t('appearance.done')}
        </button>
      </footer>
    </aside>
  );
}
