import { useEffect, useRef, useState } from 'react';
import type { Direction, Locale, Translator } from '@noto/i18n';
import { TabStrip, type GroupView, type TabView } from './TabStrip';
import { ContextMenuHost, type ContextMenuState } from './ContextMenuHost';
import type { ReactNode } from 'react';

export { ContextMenuHost } from './ContextMenuHost';
export { AppearancePanel } from './AppearancePanel';
export { AttachmentsPanel } from './AttachmentsPanel';
export { LibraryPanel } from './LibraryPanel';
export { Sidebar } from './Sidebar';
export { QuickControls } from './QuickControls';
export type { SidebarProps } from './Sidebar';
export type { QuickControlsProps, DirectionChoice, ThemeChoice } from './QuickControls';
export { SyncPanel } from './SyncPanel';
export { RecoveryBanner } from './RecoveryBanner';
export { SearchPanel } from './SearchPanel';
export { Palette } from './Palette';
export type { PaletteProps, PaletteItem } from './Palette';
export { HistoryPanel } from './HistoryPanel';
export type { HistoryPanelProps } from './HistoryPanel';
export { TimelinePanel } from './TimelinePanel';
export type { TimelinePanelProps } from './TimelinePanel';
export { KanbanPanel } from './KanbanPanel';
export type { KanbanPanelProps } from './KanbanPanel';
export { PromptsPanel } from './PromptsPanel';
export type { PromptsPanelProps } from './PromptsPanel';
export { SnippetsPanel } from './SnippetsPanel';
export type { SnippetsPanelProps } from './SnippetsPanel';
export { OutlinePanel } from './OutlinePanel';
export type { OutlinePanelProps } from './OutlinePanel';
export { FileTextView } from './FileTextView';
export type { FileTextViewProps } from './FileTextView';
export type { SearchPanelProps, SearchRow } from './SearchPanel';
export type { RecoveryBannerProps } from './RecoveryBanner';
export type { LibraryPanelProps } from './LibraryPanel';
export type { AttachmentsPanelProps } from './AttachmentsPanel';
export type { AppearancePanelProps } from './AppearancePanel';
export type { ConflictChoiceView, SyncConflictView, SyncPanelProps } from './SyncPanel';
export { ConfirmDialog } from './ConfirmDialog';
export type { ConfirmDialogProps } from './ConfirmDialog';
export type { ContextMenuState } from './ContextMenuHost';

export type { TabView, GroupView } from './TabStrip';
export { TabStrip } from './TabStrip';

export interface MenuItem {
  id: string;
  label: string;
  onSelect: () => void;
  disabled?: boolean;
  checked?: boolean;
}

export interface MenuGroup {
  id: string;
  label: string;
  items: MenuItem[];
}

export type SaveState = 'saved' | 'saving' | 'unsaved' | 'error';

export interface ShellProps {
  t: Translator;
  locale: Locale;
  dir: Direction;
  platform: 'web' | 'desktop';
  menus: MenuGroup[];
  /** Opens the search over every note. */
  onOpenSearch: () => void;
  /** True while the search panel is open, for the button's own state. */
  searchOpen?: boolean;
  tabs: TabView[];
  groups: GroupView[];
  theme: 'light' | 'dark';
  activeTabId: string | null;
  canReopen: boolean;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onNewTab: () => void;
  onReorderTab: (id: string, targetIndex: number) => void;
  onTogglePinTab: (id: string) => void;
  onRenameTab: (id: string, title: string) => void;
  onCloseOthers: (id: string) => void;
  onCloseToRight: (id: string) => void;
  onReopenClosed: () => void;
  onDuplicateTab: (id: string) => void;
  onCreateGroup: () => void;
  onRenameGroup: (id: string, name: string) => void;
  onSetGroupColor: (id: string, token: string) => void;
  onSetGroupIcon: (id: string, icon: string) => void;
  onToggleGroupCollapsed: (id: string) => void;
  onToggleGroupPinned: (id: string) => void;
  onDeleteGroup: (id: string) => void;
  onMoveTabToGroup: (tabId: string, groupId: string | null) => void;
  editor: React.ReactNode;
  contextMenu: React.ReactNode;
  appearancePanel?: React.ReactNode;
  attachmentsPanel?: React.ReactNode;
  libraryPanel?: React.ReactNode;
  syncPanel?: React.ReactNode;
  notice?: string | null;
  editorSurfaceStyle?: Record<string, string>;
  editorStyle?: Record<string, string>;
  editorSurfaceClassName?: string;
  onTabContextMenu: (tabId: string, x: number, y: number) => void;
  onGroupContextMenu: (groupId: string, x: number, y: number) => void;
  onEditorContextMenu: (x: number, y: number) => void;
  renameRequestId: string | null;
  title: string;
  onTitleChange: (value: string) => void;
  saveState: SaveState;
  syncPending?: number;
  /** Per-device text zoom, the direction override, and their controls. */
  textZoom: number;
  dirOverride: 'auto' | 'ltr' | 'rtl';
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomReset: () => void;
  onSetDirOverride: (value: 'auto' | 'ltr' | 'rtl') => void;
  wordCount: number;
  lineCount: number;
  rev: number;
  engine: string;
  about: { open: boolean; title: string; body: string; onClose: () => void };
  /** The folder tree beside the editor. */
  sidebar: ReactNode;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  /** The text-and-layout popover, placed in the status bar. */
  quickControls: ReactNode;
  shortcuts: { open: boolean; onClose: () => void };
  pwa: { canInstall: boolean; onInstall: () => void; updateReady: boolean; onReload: () => void };
  windowControls?: {
    minimize: () => void;
    maximize: () => void;
    close: () => void;
  };
}

function LogoMark() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true" className="noto-logo">
      <rect x="1.5" y="1.5" width="19" height="19" rx="5" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M6.5 15V7l9 8V7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function MenuBar({ menus }: { menus: MenuGroup[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openId) return;
    const onPointerDown = (event: PointerEvent) => {
      if (barRef.current && !barRef.current.contains(event.target as Node)) setOpenId(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenId(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openId]);

  return (
    <div className="noto-menubar" ref={barRef} role="menubar">
      {menus.map((group) => (
        <div className="noto-menu" key={group.id}>
          <button
            type="button"
            role="menuitem"
            aria-haspopup="true"
            aria-expanded={openId === group.id}
            className={`noto-menu-button ${openId === group.id ? 'is-open' : ''}`}
            onClick={() => setOpenId(openId === group.id ? null : group.id)}
          >
            {group.label}
          </button>
          {openId === group.id && (
            <ul className="noto-menu-list" role="menu">
              {group.items.map((item) => (
                <li key={item.id} role="none">
                  <button
                    type="button"
                    role={typeof item.checked === 'boolean' ? 'menuitemradio' : 'menuitem'}
                    className="noto-menu-item"
                    disabled={item.disabled}
                    aria-checked={typeof item.checked === 'boolean' ? item.checked : undefined}
                    onClick={() => {
                      setOpenId(null);
                      item.onSelect();
                    }}
                  >
                    <span className="noto-menu-check">{item.checked ? '✓' : ''}</span>
                    {item.label}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}

export function Shell(props: ShellProps) {
  const { t, dir, locale, platform, saveState } = props;
  const saveLabel =
    saveState === 'saving'
      ? t('status.saving')
      : saveState === 'unsaved'
        ? t('status.unsaved')
        : saveState === 'error'
          ? t('status.error')
          : t('status.saved');

  return (
    <div className="noto-app" dir={dir} lang={locale}>
      <header className="noto-header">
        <button
          type="button"
          className={`noto-sidebar-toggle${props.sidebarOpen ? ' is-on' : ''}`}
          onClick={props.onToggleSidebar}
          aria-pressed={props.sidebarOpen}
          title={t('shortcuts.sidebar')}
          aria-label={props.sidebarOpen ? t('sidebar.hide') : t('sidebar.show')}
        >
          <span aria-hidden="true">&#9776;</span>
        </button>
        <div className="noto-brand">
          <LogoMark />
          <span className="noto-name">{t('app.name')}</span>
          <span className="noto-tagline">{t('app.tagline')}</span>
        </div>
        <MenuBar menus={props.menus} />
        <div className="noto-header-right">
          <button
            type="button"
            className={`noto-search-button${props.searchOpen ? ' is-on' : ''}`}
            onClick={props.onOpenSearch}
            title={`${t('search.openAll')} (Ctrl+Shift+F)`}
            aria-label={t('search.openAll')}
          >
            <span aria-hidden="true">&#9906;</span>
            <span className="noto-search-button-label">{t('search.short')}</span>
          </button>
          <span className={`noto-save noto-save-${saveState}`} aria-live="polite">
            <span className="noto-dot" aria-hidden="true" />
            {saveLabel}
          </span>
          {platform === 'desktop' && props.windowControls && (
            <div className="noto-window-controls">
              <button type="button" aria-label="Minimize" onClick={props.windowControls.minimize}>
                &#8211;
              </button>
              <button type="button" aria-label="Maximize" onClick={props.windowControls.maximize}>
                &#9633;
              </button>
              <button type="button" aria-label="Close" className="is-close" onClick={props.windowControls.close}>
                &#215;
              </button>
            </div>
          )}
        </div>
      </header>

      <TabStrip
        tabs={props.tabs}
        groups={props.groups}
        theme={props.theme}
        activeTabId={props.activeTabId}
        dir={dir}
        t={t}
        canReopen={props.canReopen}
        onSelect={props.onSelectTab}
        onClose={props.onCloseTab}
        onNew={props.onNewTab}
        onReorder={props.onReorderTab}
        onTogglePin={props.onTogglePinTab}
        onRename={props.onRenameTab}
        onCloseOthers={props.onCloseOthers}
        onCloseToRight={props.onCloseToRight}
        onReopen={props.onReopenClosed}
        onDuplicate={props.onDuplicateTab}
        onCreateGroup={props.onCreateGroup}
        onRenameGroup={props.onRenameGroup}
        onSetGroupColor={props.onSetGroupColor}
        onSetGroupIcon={props.onSetGroupIcon}
        onToggleGroupCollapsed={props.onToggleGroupCollapsed}
        onToggleGroupPinned={props.onToggleGroupPinned}
        onDeleteGroup={props.onDeleteGroup}
        onMoveTabToGroup={props.onMoveTabToGroup}
        onContextMenu={props.onTabContextMenu}
        onGroupContextMenu={props.onGroupContextMenu}
        renameRequestId={props.renameRequestId}
      />

      <div className="noto-body">
      {props.sidebar}
      <main className="noto-main">
        {props.activeTabId ? (
          <section className="noto-editor" aria-label="Editor" style={props.editorStyle}>
            <input
              className="noto-title"
              value={props.title}
              placeholder={t('doc.untitled')}
              onChange={(event) => props.onTitleChange(event.target.value)}
              aria-label="Document title"
            />
            <div
              className={`noto-editor-surface ${props.editorSurfaceClassName ?? ''}`.trim()}
              style={props.editorSurfaceStyle}
              onContextMenu={(event) => { event.preventDefault(); props.onEditorContextMenu(event.clientX, event.clientY); }}>{props.editor}</div>
          </section>
        ) : (
          <section className="noto-empty">
            <h2>{t('empty.title')}</h2>
            <p>{t('empty.hint')}</p>
            <button type="button" className="noto-primary" onClick={props.onNewTab}>
              {t('action.newDocument')}
            </button>
          </section>
        )}
      </main>
      </div>

      {props.pwa.updateReady && (
        <div className="noto-update" role="status">
          <span>{t('pwa.update')}</span>
          <button type="button" className="noto-primary" onClick={props.pwa.onReload}>
            {t('pwa.reload')}
          </button>
        </div>
      )}

      <footer className="noto-status">
        <span>{saveLabel}</span>
        <span className="noto-sep" aria-hidden="true">
          ·
        </span>
        <span>
          {props.wordCount} {props.wordCount === 1 && locale === 'en' ? 'word' : t('status.words')}
        </span>
        <span className="noto-sep" aria-hidden="true">
          ·
        </span>
        <span>
          {props.lineCount} {props.lineCount === 1 && locale === 'en' ? 'line' : t('status.lines')}
        </span>
        <span className="noto-sep" aria-hidden="true">
          ·
        </span>
        <span>
          {t('status.rev')} {props.rev}
        </span>
        <span className="noto-status-right">
          {typeof props.syncPending === 'number' && props.syncPending > 0 && (
            <span className="noto-sync-pending" data-sync-pending={props.syncPending}>
              {t('status.pendingSync', { count: props.syncPending })}
            </span>
          )}
          <span>{t('status.local')}</span>
          <span className="noto-sep" aria-hidden="true">
            ·
          </span>
          <span>
            {t('status.engine')}: <bdi>{props.engine}</bdi>
          </span>
          <span className="noto-sep" aria-hidden="true">
            ·
          </span>
          {props.quickControls}
          <span className="noto-zoom" role="group" aria-label={t('action.zoomIn')}>
            <button
              type="button"
              className="noto-zoom-button"
              onClick={props.onZoomOut}
              title={t('action.zoomOut')}
              aria-label={t('action.zoomOut')}
            >
              &#8722;
            </button>
            <button
              type="button"
              className="noto-zoom-value"
              onClick={props.onZoomReset}
              title={t('action.zoomReset')}
              aria-label={t('action.zoomReset')}
            >
              {Math.round(props.textZoom * 100)}%
            </button>
            <button
              type="button"
              className="noto-zoom-button"
              onClick={props.onZoomIn}
              title={t('action.zoomIn')}
              aria-label={t('action.zoomIn')}
            >
              +
            </button>
          </span>
          <button
            type="button"
            className="noto-dir-toggle"
            onClick={() => props.onSetDirOverride(dir === 'rtl' ? 'ltr' : 'rtl')}
            aria-pressed={dir === 'rtl'}
            title={t('action.direction')}
          >
            {dir === 'rtl' ? 'RTL' : 'LTR'}
          </button>
        </span>
      </footer>

      {props.contextMenu}
      {props.appearancePanel}
      {props.attachmentsPanel}
      {props.libraryPanel}
      {props.syncPanel}
      {props.notice ? (
        <div className="noto-notice" role="status">
          {props.notice}
        </div>
      ) : null}

      {props.shortcuts.open && (
        <div className="noto-modal-backdrop" role="presentation" onClick={props.shortcuts.onClose}>
          <div
            className="noto-modal noto-shortcuts"
            role="dialog"
            aria-modal="true"
            aria-label={t('shortcuts.title')}
            onClick={(event) => event.stopPropagation()}
          >
            <h2>{t('shortcuts.title')}</h2>
            <h3>{t('shortcuts.files')}</h3>
            <dl>
              <dt><kbd>Alt</kbd> + <kbd>T</kbd> / <kbd>Ctrl</kbd> + <kbd>T</kbd></dt><dd>{t('shortcuts.newDoc')}</dd>
              <dt><kbd>Alt</kbd> + <kbd>W</kbd> / <kbd>Ctrl</kbd> + <kbd>W</kbd></dt><dd>{t('shortcuts.closeDoc')}</dd>
              <dt><kbd>Alt</kbd> + <kbd>Shift</kbd> + <kbd>T</kbd></dt><dd>{t('shortcuts.reopenDoc')}</dd>
              <dt><kbd>Alt</kbd> + <kbd>S</kbd> / <kbd>Ctrl</kbd> + <kbd>S</kbd></dt><dd>{t('shortcuts.save')}</dd>
              <dt><kbd>Alt</kbd> + <kbd>1</kbd> … <kbd>9</kbd></dt><dd>{t('shortcuts.switchDoc')}</dd>
              <dt><kbd>Alt</kbd> + <kbd>Tab</kbd></dt><dd>{t('shortcuts.nextDoc')}</dd>
              <dt><kbd>Alt</kbd> + <kbd>B</kbd></dt><dd>{t('shortcuts.sidebar')}</dd>
            </dl>
            <h3>{t('shortcuts.view')}</h3>
            <dl>
              <dt><kbd>Ctrl</kbd> + <kbd>+</kbd></dt><dd>{t('shortcuts.zoomIn')}</dd>
              <dt><kbd>Ctrl</kbd> + <kbd>-</kbd></dt><dd>{t('shortcuts.zoomOut')}</dd>
              <dt><kbd>Ctrl</kbd> + <kbd>0</kbd></dt><dd>{t('shortcuts.zoomReset')}</dd>
              <dt><kbd>Alt</kbd> + <kbd>A</kbd></dt><dd>{t('shortcuts.quick')}</dd>
              <dt><kbd>Alt</kbd> + <kbd>R</kbd></dt><dd>{t('shortcuts.direction')}</dd>
            </dl>
            <p className="noto-shortcuts-note">{t('shortcuts.note')}</p>
            <button type="button" className="noto-primary" onClick={props.shortcuts.onClose} autoFocus>
              OK
            </button>
          </div>
        </div>
      )}

      {props.about.open && (
        <div className="noto-modal-backdrop" role="presentation" onClick={props.about.onClose}>
          <div
            className="noto-modal"
            role="dialog"
            aria-modal="true"
            aria-label={props.about.title}
            onClick={(event) => event.stopPropagation()}
          >
            <h2>{props.about.title}</h2>
            <p>{props.about.body}</p>
            <button type="button" className="noto-primary" onClick={props.about.onClose} autoFocus>
              OK
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
