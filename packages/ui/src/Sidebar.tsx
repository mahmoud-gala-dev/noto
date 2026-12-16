import { useMemo, useState } from 'react';
import type { Translator } from '@noto/i18n';
import type { DocumentSummary, Folder, Workspace } from '@noto/shared-types';

export interface SidebarProps {
  t: Translator;
  workspaces: Workspace[];
  activeWorkspaceId: string | null;
  folders: Folder[];
  documents: DocumentSummary[];
  activeDocumentId: string | null;
  onSwitchWorkspace: (id: string) => void;
  onOpenDocument: (id: string) => void;
  onCreateDocument: (folderId: string | null) => void;
  onCreateFolder: (name: string, parentId: string | null) => void;
  onRenameFolder: (id: string, name: string) => void;
  onHide: () => void;
}

const FolderIcon = () => (
  <svg className="noto-tree-icon" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
    <path
      d="M2.5 5.5A1.5 1.5 0 0 1 4 4h3.4c.4 0 .8.16 1.06.44l1.1 1.12c.28.28.66.44 1.06.44H16a1.5 1.5 0 0 1 1.5 1.5v7A1.5 1.5 0 0 1 16 16H4a1.5 1.5 0 0 1-1.5-1.5v-9Z"
      fill="currentColor"
      opacity="0.9"
    />
  </svg>
);

const FileIcon = () => (
  <svg className="noto-tree-icon" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
    <path
      d="M5 2.5h6.2L16 7.3v10.2A1.5 1.5 0 0 1 14.5 19h-9A1.5 1.5 0 0 1 4 17.5v-13A1.5 1.5 0 0 1 5.5 3Z"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
    <path d="M11 2.7V7.5h4.7" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    <text x="10" y="15.6" textAnchor="middle" fontSize="5.4" fontFamily="ui-monospace, monospace" fill="currentColor">
      TXT
    </text>
  </svg>
);

const Chevron = ({ open }: { open: boolean }) => (
  <svg className={`noto-tree-chevron${open ? ' is-open' : ''}`} viewBox="0 0 16 16" aria-hidden="true" focusable="false">
    <path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

/**
 * The library as a folder tree: a group is a folder, a document is a txt file.
 * Clicking a folder opens it and shows the files inside; clicking a file opens it
 * in a tab. The icons are the two shapes that tell them apart at a glance.
 */
export function Sidebar(props: SidebarProps) {
  const { t, folders, documents, activeDocumentId, activeWorkspaceId, workspaces } = props;
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const [draftFolder, setDraftFolder] = useState<string | null>(null);

  const sortedFolders = useMemo(
    () => [...folders].sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : 0)),
    [folders],
  );
  const loose = documents.filter((doc) => !doc.folderId);
  const activeWorkspace = workspaces.find((workspace) => workspace.id === activeWorkspaceId) ?? null;

  const toggle = (id: string) => setClosed((current) => ({ ...current, [id]: !current[id] }));

  const fileRow = (doc: DocumentSummary, depth: number) => (
    <button
      key={doc.id}
      type="button"
      className={`noto-tree-row noto-tree-file${doc.id === activeDocumentId ? ' is-active' : ''}`}
      style={{ paddingInlineStart: 10 + depth * 14 }}
      onClick={() => props.onOpenDocument(doc.id)}
      title={doc.title || t('doc.untitled')}
      data-document-id={doc.id}
    >
      <FileIcon />
      <span className="noto-tree-name">{doc.title || t('doc.untitled')}</span>
    </button>
  );

  return (
    <aside className="noto-sidebar" aria-label={t('sidebar.title')}>
      <div className="noto-sidebar-head">
        <span className="noto-sidebar-title">{t('sidebar.title')}</span>
        <button
          type="button"
          className="noto-sidebar-hide"
          onClick={props.onHide}
          aria-label={t('sidebar.hide')}
          title={t('sidebar.hide')}
        >
          &#8249;
        </button>
      </div>

      {workspaces.length > 1 && (
        <select
          className="noto-sidebar-workspace"
          value={activeWorkspace?.id ?? ''}
          onChange={(event) => props.onSwitchWorkspace(event.target.value)}
          aria-label={t('library.workspace')}
        >
          {workspaces.map((workspace) => (
            <option key={workspace.id} value={workspace.id}>
              {workspace.name}
            </option>
          ))}
        </select>
      )}

      <div className="noto-tree" role="tree" aria-label={t('sidebar.folders')}>
        {sortedFolders.map((folder) => {
          const isOpen = !closed[folder.id];
          const docs = documents.filter((doc) => doc.folderId === folder.id);
          return (
            <div key={folder.id} className="noto-tree-group" role="treeitem" aria-expanded={isOpen}>
              <div className="noto-tree-folder-row">
                <button type="button" className="noto-tree-row noto-tree-folder" onClick={() => toggle(folder.id)}>
                  <Chevron open={isOpen} />
                  <FolderIcon />
                  <span className="noto-tree-name">{folder.name}</span>
                  <span className="noto-tree-count">{docs.length}</span>
                </button>
                <button
                  type="button"
                  className="noto-tree-add"
                  onClick={() => props.onCreateDocument(folder.id)}
                  aria-label={`${t('action.newDocument')} — ${folder.name}`}
                  title={t('action.newDocument')}
                >
                  +
                </button>
              </div>
              {isOpen && (
                <div className="noto-tree-children" role="group">
                  {docs.length === 0 && <p className="noto-tree-empty">{t('sidebar.emptyFolder')}</p>}
                  {docs.map((doc) => fileRow(doc, 1))}
                </div>
              )}
            </div>
          );
        })}

        <div className="noto-tree-group" role="treeitem" aria-expanded="true">
          <div className="noto-tree-folder-row">
            <span className="noto-tree-row noto-tree-folder is-static">
              <Chevron open />
              <FolderIcon />
              <span className="noto-tree-name">{t('sidebar.loose')}</span>
              <span className="noto-tree-count">{loose.length}</span>
            </span>
          </div>
          <div className="noto-tree-children" role="group">
            {loose.length === 0 && <p className="noto-tree-empty">{t('sidebar.emptyFolder')}</p>}
            {loose.map((doc) => fileRow(doc, 1))}
          </div>
        </div>
      </div>

      <div className="noto-sidebar-foot">
        {draftFolder === null ? (
          <button type="button" className="noto-sidebar-action" onClick={() => setDraftFolder('')}>
            <FolderIcon />
            {t('sidebar.newFolder')}
          </button>
        ) : (
          <form
            className="noto-sidebar-draft"
            onSubmit={(event) => {
              event.preventDefault();
              const name = draftFolder.trim();
              if (name) props.onCreateFolder(name, null);
              setDraftFolder(null);
            }}
          >
            <input
              autoFocus
              value={draftFolder}
              onChange={(event) => setDraftFolder(event.target.value)}
              placeholder={t('sidebar.folderName')}
              aria-label={t('sidebar.folderName')}
              onBlur={() => setDraftFolder(null)}
            />
          </form>
        )}
        <button type="button" className="noto-sidebar-action" onClick={() => props.onCreateDocument(null)}>
          <FileIcon />
          {t('action.newDocument')}
        </button>
      </div>
    </aside>
  );
}
