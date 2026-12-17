import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ClosedTabsStack,
  CommandRegistry,
  GROUP_PALETTE,
  MAX_ATTACHMENT_BYTES,
  MAX_IMAGE_BYTES,
  MAX_TOTAL_ATTACHMENT_BYTES,
  fitsBudget,
  formatBytes,
  appearanceToStored,
  appearanceToStyle,
  applyTableOp,
  emptyTable,
  findTableAt,
  type TableOp,
  fitRichDocument,
  markdownToRich,
  resolveDocumentAppearance,
  safeAttachmentName,
  sniffImageType,
  sha256Hex,
  storedToAppearance,
  THEME_SURFACES,
  type Background,
  type TypographyLayer,
  richSwitchWarnings,
  richToMarkdown,
  type RichDocument,
  type RichSwitchWarning,
  groupColor,
  groupTabs,
  fontExtrasFromJson,
  fontExtrasToJson,
  nextActiveId,
  planCloseOthers,
  planCloseToRight,
  planReorder,
  positionAfter,
  positionBetween,
  positionFirst,
  findMatches,
  makeSnippet,
  parseOutline,
  parseSnippets,
  filterPrompts,
  PROJECTS_KEY,
  cleanMarkdown,
  SAVED_SEARCHES_KEY,
  kanbanCards,
  dailyDate,
  dailyStarter,
  isDay,
  sortDaily,
  type DailyNote,
  setCardState,
  type KanbanCard,
  type TaskState,
  elementFontsFromJson,
  elementFontsToJson,
  elementFontStyle,
  emptyElementFonts,
  type ElementFonts,
  type HeadingLevel,
  buildAchievementReport,
  projectNames,
  projectOf,
  todayTemplate,
  type ProjectMap,
  filterSnippets,
  snippetLanguages,
  foldForSearch,
  type Snippet,
  type PromptNote,
  type OutlineHeading,
  rankResults,
  searchNotes,
  type SearchMatch,
  shortcutIndexToId,
  resolveShortcut,
  sortTabs,
  type ClosedTabRecord,
} from '@noto/core';
import { installAvailable, onInstallAvailable, promptInstall, watchForUpdates } from './pwa';
import {
  CodeEditor,
  RichEditor,
  type CodeEditorHandle,
  type RichEditorHandle,
  type TableAction,
} from '@noto/editor';
import { createTranslator, directionFor, type Locale } from '@noto/i18n';
import { isIndexableFile, loadFileTextIndex, readFileText, saveFileTextIndex, type FileTextIndex } from './file-index';
import { buildArchive, readArchive, type ArchiveNote } from './archive';
import { docxFileName, markdownToDocx, withoutLeadingTitle } from './docx';
import { markdownToPrintHtml } from './print';
import { SNAPSHOT_EVERY_MS, pushSnapshot, snapshotKey, type Snapshot } from './snapshots';
import {
  BACKUP_FOLDER_KEY,
  BACKUP_LAST_KEY,
  backupDue,
  backupFileName,
  backupPermission,
  pickBackupFolder,
  requestBackupPermission,
  supportsBackup,
  writeBackupFile,
  type BackupPermission,
} from './backup';
import type {
  Attachment,
  DocumentRecord,
  DocumentSummary,
  Folder,
  JournalEntry,
  Tab,
  TabGroup,
  Workspace,
} from '@noto/shared-types';
import { RevConflictError, type StorePort } from '@noto/storage';
import { hasUnsyncedChanges, mergeRemote, needsRefresh, planAttachmentUploads, readSyncConfig, resolveConflict, runAttachmentUploads, SupabaseAuth, SupabaseTransport, SyncEngine, toRemoteChanges, uploadAttachment, type MergeConflict, type SupabaseSession } from '@noto/sync';
import {
  conflictForPanel,
  connectErrorMessage,
  loadSyncSession,
  loadSyncSettings,
  saveSyncSession,
  saveSyncSettings,
  type SyncSettings,
} from './sync-panel';
import {
  Shell,
  AppearancePanel,
  AttachmentsPanel,
  LibraryPanel,
  Sidebar,
  QuickControls,
  SyncPanel,
  RecoveryBanner,
  ConfirmDialog,
  SearchPanel,
  FileTextView,
  Palette,
  OutlinePanel,
  SnippetsPanel,
  PromptsPanel,
  KanbanPanel,
  TimelinePanel,
  HistoryPanel,
  type PaletteItem,
  type SearchRow,
  ContextMenuHost,
  type ContextMenuState,
  type GroupView,
  type MenuGroup,
  type SaveState,
  type TabView,
} from '@noto/ui';

const MIME_BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  pdf: 'application/pdf',
  txt: 'text/plain',
  md: 'text/markdown',
  json: 'application/json',
};

/** The content type the bucket should record for a file name. */
const mimeOf = (filename: string): string => {
  const extension = filename.split('.').pop()?.toLowerCase() ?? '';
  return MIME_BY_EXT[extension] ?? 'application/octet-stream';
};

/** The rich editor and the markdown table module name the same actions differently. */
const TABLE_OP: Record<TableAction, TableOp> = {
  addRowBefore: 'addRowAbove',
  addRowAfter: 'addRowBelow',
  deleteRow: 'deleteRow',
  addColumnBefore: 'addColumnBefore',
  addColumnAfter: 'addColumnAfter',
  deleteColumn: 'deleteColumn',
  deleteTable: 'deleteTable',
};

const WELCOME = `مرحباً بك في نوتو.
Welcome to NOTO.

- كل تبويب مستند حقيقي محفوظ، والكتابة بتتحفظ لوحدها.
- Every tab is a real document, and your text saves as you type.
- اسحب التبويب من مكانه لغيره، ودوس دبل كليك على اسمه تغيّره.
- Drag a tab to reorder it, double-click its title to rename it.
- Ctrl+T جديد، Ctrl+W يقفل، Ctrl+Shift+T يرجّع اللي اتقفل.
`;

type ThemeMode = 'light' | 'dark' | 'system';

interface OpenTab {
  id: string;
  documentId: string;
  title: string;
  dirty: boolean;
  pinned: boolean;
  position: string;
  editorType: string;
  cursor: { anchor: number; head: number; scrollTop: number } | null;
  groupId: string | null;
}

interface UiPreferences {
  theme?: ThemeMode;
  locale?: Locale;
  wordWrap?: boolean;
}

const SAVE_DEBOUNCE_MS = 600;

/* Text zoom and text direction are device settings, not document settings:
   they live in localStorage so each machine keeps its own reading comfort. */
const ZOOM_KEY = 'noto.text-zoom';
const DIR_KEY = 'noto.text-direction';
const ZOOM_MIN = 0.7;
const ZOOM_MAX = 2.4;
const ZOOM_STEP = 0.1;
type DirectionOverride = 'auto' | 'ltr' | 'rtl';

const clampZoom = (value: number): number =>
  Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(value * 100) / 100));

function readTextZoom(): number {
  try {
    const raw = window.localStorage.getItem(ZOOM_KEY);
    const parsed = raw === null ? 1 : Number(raw);
    return Number.isFinite(parsed) && parsed >= ZOOM_MIN && parsed <= ZOOM_MAX ? parsed : 1;
  } catch {
    return 1;
  }
}

const SIDEBAR_KEY = 'noto.sidebar';

function readSidebarOpen(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_KEY) !== 'hidden';
  } catch {
    return true;
  }
}

function readDirOverride(): DirectionOverride {
  try {
    const raw = window.localStorage.getItem(DIR_KEY);
    return raw === 'ltr' || raw === 'rtl' ? raw : 'auto';
  } catch {
    return 'auto';
  }
}

export interface AppProps {
  store: StorePort;
  platform: 'web' | 'desktop';
  windowControls?: {
    minimize: () => void;
    maximize: () => void;
    close: () => void;
  };
}

export function App({ store, platform, windowControls }: AppProps) {
  const [ready, setReady] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);
  const [locale, setLocale] = useState<Locale>('en');
  const [theme, setTheme] = useState<ThemeMode>('system');
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>('light');
  const [wordWrap, setWordWrap] = useState(true);
  const [tabs, setTabs] = useState<OpenTab[]>([]);
  const [groups, setGroups] = useState<GroupView[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [title, setTitle] = useState('');
  const [rev, setRev] = useState(1);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [aboutOpen, setAboutOpen] = useState(false);
  const [switchAsk, setSwitchAsk] = useState<{ tabId: string; reasons: RichSwitchWarning[] } | null>(null);
  const [appearanceLayer, setAppearanceLayer] = useState<{ background: Background | null; typography: TypographyLayer }>({
    background: null,
    typography: {},
  });
  const [elementFonts, setElementFonts] = useState<ElementFonts>(emptyElementFonts);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [attachmentsOpen, setAttachmentsOpen] = useState(false);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [recovery, setRecovery] = useState<JournalEntry[]>([]);
  const [syncPending, setSyncPending] = useState(0);
  const [syncOpen, setSyncOpen] = useState(false);
  const [syncSettings, setSyncSettings] = useState<SyncSettings | null>(() => loadSyncSettings());
  const [syncConflicts, setSyncConflicts] = useState<MergeConflict[]>([]);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [syncUploaded, setSyncUploaded] = useState<string[]>([]);
  const [syncUploadStatus, setSyncUploadStatus] = useState<string | null>(null);
  const [syncSession, setSyncSession] = useState<SupabaseSession | null>(() => loadSyncSession());
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [pushNotice, setPushNotice] = useState<string | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [workspaceDocs, setWorkspaceDocs] = useState<DocumentSummary[]>([]);
  const richEditorRef = useRef<RichEditorHandle | null>(null);
  const codeEditorRef = useRef<CodeEditorHandle | null>(null);
  const mediaUrlsRef = useRef<Map<string, string>>(new Map());
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [canReopen, setCanReopen] = useState(false);
  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const [tableDialog, setTableDialog] = useState<{ rows: number; columns: number } | null>(null);

  // ------------------------------------------------------- search, every note ---
  // The corpus is every note's title and text, read once when the panel opens.
  // A search never touches the store: it folds the text and the query the same
  // way and walks the result, so typing stays instant after the first read.
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchCorpus, setSearchCorpus] = useState<{ id: string; title: string; text: string }[]>([]);
  const [searchFiles, setSearchFiles] = useState<{ id: string; title: string; text: string; noteId: string; noteTitle: string }[]>([]);
  const [searchBusy, setSearchBusy] = useState(false);
  const [savedSearches, setSavedSearches] = useState<string[]>([]);
  const [archiveBusy, setArchiveBusy] = useState(false);
  // The weekly backup: the folder the user picked, what it allows right now,
  // and when the last copy was written.
  const [backupHandle, setBackupHandle] = useState<FileSystemDirectoryHandle | null>(null);
  const [backupState, setBackupState] = useState<BackupPermission>('unsupported');
  const [backupLastAt, setBackupLastAt] = useState<number | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const backupBusyRef = useRef(false);
  backupBusyRef.current = backupBusy;
  const [storageWarn, setStorageWarn] = useState<number | null>(null);
  const [storageHidden, setStorageHidden] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [snippetsOpen, setSnippetsOpen] = useState(false);
  const [kanbanOpen, setKanbanOpen] = useState(false);
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyList, setHistoryList] = useState<Snapshot[]>([]);
  const historyRef = useRef<Snapshot[]>([]);
  historyRef.current = historyList;
  const [dailyList, setDailyList] = useState<DailyNote[]>([]);
  const [snippetQuery, setSnippetQuery] = useState('');
  const [snippetList, setSnippetList] = useState<Snippet[]>([]);
  const [promptsOpen, setPromptsOpen] = useState(false);
  const [promptQuery, setPromptQuery] = useState('');
  const [promptList, setPromptList] = useState<PromptNote[]>([]);
  const [projects, setProjects] = useState<ProjectMap>({});
  const [projectDialog, setProjectDialog] = useState<{ value: string } | null>(null);
  const [backupHidden, setBackupHidden] = useState(false);
  const openPaletteRef = useRef<() => void>(() => undefined);
  const openSnippetsRef = useRef<() => Promise<void>>(async () => undefined);
  const openPromptsRef = useRef<() => Promise<void>>(async () => undefined);
  const startTodayRef = useRef<() => Promise<void>>(async () => undefined);
  const buildReportRef = useRef<() => Promise<void>>(async () => undefined);
  const cleanNoteRef = useRef<() => void>(() => undefined);
  const openKanbanRef = useRef<() => void>(() => undefined);
  const openTodayNoteRef = useRef<() => Promise<void>>(async () => undefined);
  const openTimelineRef = useRef<() => Promise<void>>(async () => undefined);
  const exportWordRef = useRef<() => void>(() => undefined);
  const printNoteRef = useRef<() => void>(() => undefined);
  const takeSnapshotRef = useRef<() => Promise<void>>(async () => undefined);
  const openHistoryRef = useRef<() => Promise<void>>(async () => undefined);
  const pasteScreenshotRef = useRef<() => Promise<void>>(async () => undefined);
  const openDocumentByIdRef = useRef<((id: string) => Promise<void>) | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [hitState, setHitState] = useState<{ documentId: string; matches: SearchMatch[]; index: number } | null>(null);
  // The text read out of uploaded files, and the file whose text is on screen.
  const [fileText, setFileText] = useState<FileTextIndex>({});
  const [fileView, setFileView] = useState<{ attachmentId: string; filename: string; noteId: string; noteTitle: string; index: number } | null>(null);
  const fileTextRef = useRef<FileTextIndex>({});
  const indexFileRef = useRef<((attachment: { id: string; filename: string; mimeType: string }) => Promise<void>) | null>(null);
  const indexingRef = useRef<Set<string>>(new Set());
  fileTextRef.current = fileText;
  const applyEditorSwitchRef = useRef<
    ((tabId: string, next: 'rich' | 'plain', options?: { normalise?: boolean }) => Promise<void>) | null
  >(null);
  const [editorKey, setEditorKey] = useState(0);
  const switchEditorTypeRef = useRef<(id: string) => Promise<void>>(async () => undefined);
  const richRef = useRef<RichDocument | null>(null);
  const [renameRequestId, setRenameRequestId] = useState<string | null>(null);

  const [textZoom, setTextZoom] = useState<number>(readTextZoom);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(readSidebarOpen);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [quickRequest, setQuickRequest] = useState(0);
  const [canInstall, setCanInstall] = useState<boolean>(installAvailable);
  const [updateReady, setUpdateReady] = useState(false);
  const [dirOverride, setDirOverride] = useState<DirectionOverride>(readDirOverride);
  const customJsonRef = useRef<string>('{}');
  // Declared early so the document helpers can reach them whatever the order.
  const refreshLibraryRef = useRef<(workspaceId: string) => Promise<void>>(async () => undefined);
  const attachFileRef = useRef<(file: File) => Promise<{ id: string; filename: string } | null>>(async () => null);
  const localeRef = useRef<Locale>(locale);
  localeRef.current = locale;

  const t = useMemo(() => createTranslator(locale), [locale]);
  const dir = dirOverride === 'auto' ? directionFor(locale) : dirOverride;
  const activeTab = tabs.find((tab) => tab.id === activeTabId) ?? null;

  const workspaceRef = useRef<string | null>(null);
  const sessionRef = useRef<string | null>(null);
  const docRef = useRef<DocumentRecord | null>(null);
  const tabsRef = useRef<OpenTab[]>([]);
  const activeTabRef = useRef<string | null>(null);
  const textRef = useRef('');
  const titleRef = useRef('');
  const revRef = useRef(1);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const journalTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prefLoadedRef = useRef(false);
  const closedRef = useRef(new ClosedTabsStack(25));
  const groupsRef = useRef<GroupView[]>([]);
  const cursorRef = useRef<{ anchor: number; head: number; scrollTop: number } | null>(null);

  const setTabsAndRef = useCallback((next: OpenTab[]) => {
    const ordered = sortTabs(next);
    tabsRef.current = ordered;
    setTabs(ordered);
  }, []);

  useEffect(() => {
    activeTabRef.current = activeTabId;
  }, [activeTabId]);

  const setGroupsAndRef = useCallback((next: GroupView[]) => {
    groupsRef.current = next;
    setGroups(next);
  }, []);

  const applyRecord = useCallback((record: DocumentRecord) => {
    const body = record.body;
    if (body?.richJson) {
      try {
        richRef.current = JSON.parse(body.richJson) as RichDocument;
      } catch {
        richRef.current = markdownToRich(body.text ?? '');
      }
    } else {
      richRef.current = markdownToRich(body?.text ?? '');
    }
    setEditorKey((key) => key + 1);
    docRef.current = record;
    revRef.current = record.rev;
    textRef.current = record.body?.text ?? '';
    titleRef.current = record.title;
    setRev(record.rev);
    setText(record.body?.text ?? '');
    setTitle(record.title);
  }, []);

  const persist = useCallback(async (): Promise<void> => {
    const current = docRef.current;
    if (!current) return;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const nextText = textRef.current;
    const nextTitle = titleRef.current;
    const bodyChanged = nextText !== (current.body?.text ?? '');
    const titleChanged = nextTitle !== current.title;
    if (!bodyChanged && !titleChanged) {
      setSaveState('saved');
      return;
    }
    setSaveState('saving');
    try {
      let record = current;
      if (bodyChanged || titleChanged) {
        const tab = tabsRef.current.find((candidate) => candidate.id === activeTabRef.current);
        const isRich = tab?.editorType === 'rich';
        const snapshot = richRef.current;
        const snapshotMarkdown = snapshot ? richToMarkdown(snapshot) : null;
        const richStale = !isRich && snapshotMarkdown !== null && snapshotMarkdown !== nextText;
        record = await store.saveBody(
          current.id,
          {
            text: nextText,
            richJson: snapshot ? JSON.stringify(snapshot) : null,
            format: isRich ? 'rich' : 'text',
            richStale,
          },
          revRef.current,
        );
      }
      if (titleChanged) {
        const renamed = await store.renameDocument(record.id, nextTitle);
        record = { ...record, ...renamed };
      }
      if (docRef.current?.id !== current.id) {
        // The user switched documents while this save was in flight: keep the
        // tabs in sync but never adopt the old record as the active document.
        setTabsAndRef(
          tabsRef.current.map((tab) => (tab.documentId === current.id ? { ...tab, title: record.title } : tab)),
        );
        return;
      }
      docRef.current = record;
      revRef.current = record.rev;
      setRev(record.rev);
      setSaveState('saved');
      void store.clearJournal(record.id).catch(() => undefined);
      void store
        .countPendingSyncOperations()
        .then(setSyncPending)
        .catch(() => undefined);
      setTabsAndRef(
        tabsRef.current.map((tab) =>
          tab.id === activeTabRef.current ? { ...tab, title: record.title, dirty: false } : tab,
        ),
      );
    } catch (error) {
      if (error instanceof RevConflictError) {
        const fresh = await store.getDocument(current.id);
        if (fresh) {
          docRef.current = fresh;
          revRef.current = fresh.rev;
          setRev(fresh.rev);
          await persist();
          return;
        }
      }
      setSaveState('error');
      setNotice(t('save.failed'));
      throw error;
    }
  }, [setTabsAndRef, store, t]);

  /**
   * Writes the text as it is right now, before the debounced save. A crash
   * between two saves costs nothing: the journal is what the recovery banner
   * reads on the next boot.
   */
  const writeJournal = useCallback(() => {
    const documentId = activeDocumentIdRef.current;
    if (!documentId) return;
    const tab = tabsRef.current.find((candidate) => candidate.id === activeTabRef.current);
    const snapshot = richRef.current;
    void store
      .writeJournal({
        documentId,
        text: textRef.current,
        richJson: snapshot ? JSON.stringify(snapshot) : null,
        format: tab?.editorType === 'rich' ? 'rich' : 'text',
        updatedAt: Date.now(),
      })
      .catch(() => undefined);
  }, [store]);

  const scheduleJournal = useCallback(() => {
    if (journalTimer.current !== null) return;
    journalTimer.current = setTimeout(() => {
      journalTimer.current = null;
      writeJournal();
    }, 120);
  }, [writeJournal]);

  const scheduleSave = useCallback(() => {
    scheduleJournal();
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      void persist().catch((error: unknown) => console.error('NOTO save failed', error));
    }, SAVE_DEBOUNCE_MS);
  }, [persist, scheduleJournal]);

  /** Writes the outgoing tab's cursor and scroll so the session restores exactly. */
  const rememberActiveTab = useCallback(async () => {
    const id = activeTabRef.current;
    const tab = tabsRef.current.find((candidate) => candidate.id === id);
    const cursor = cursorRef.current;
    if (!tab || !cursor) return;
    await store
      .upsertTab({
        id: tab.id,
        sessionId: sessionRef.current ?? '',
        documentId: tab.documentId,
        groupId: tab.groupId,
        position: tab.position,
        pinned: tab.pinned,
        editorType: tab.editorType as Tab['editorType'],
        cursorJson: JSON.stringify({ anchor: cursor.anchor, head: cursor.head }),
        scrollTop: cursor.scrollTop,
        dirty: tab.dirty,
      })
      .catch(() => undefined);
    setTabsAndRef(
      tabsRef.current.map((candidate) => (candidate.id === tab.id ? { ...candidate, cursor } : candidate)),
    );
  }, [setTabsAndRef, store]);

  const openTab = useCallback(
    async (tabId: string) => {
      if (tabId === activeTabRef.current) return;
      await persist().catch(() => undefined);
      await rememberActiveTab();
      const tab = tabsRef.current.find((candidate) => candidate.id === tabId);
      if (!tab) return;
      const record = await store.getDocument(tab.documentId);
      if (!record) return;
      applyRecord(record);
      cursorRef.current = tab.cursor;
      setActiveTabId(tabId);
      setSaveState('saved');
    },
    [applyRecord, persist, rememberActiveTab, store],
  );

  const addDocument = useCallback(
    async (options: { seed?: boolean; text?: string; title?: string; pinned?: boolean; folderId?: string | null } = {}) => {
      const workspaceId = workspaceRef.current;
      const sessionId = sessionRef.current;
      if (!workspaceId || !sessionId) return;
      // Flush whatever is in the current document before leaving it, so a new
      // tab can never swallow unsaved text.
      if (docRef.current) {
        await persist().catch(() => undefined);
        await rememberActiveTab();
      }
      let record = await store.createDocument({
        workspaceId,
        title: options.title ?? t('doc.untitled'),
      });
      if (options.folderId) {
        await store.setDocumentFolder(record.id, options.folderId).catch(() => undefined);
        await refreshLibraryRef.current(workspaceId);
      }
      const body = options.text ?? (options.seed ? WELCOME : '');
      if (body) {
        record = await store.saveBody(record.id, { text: body, format: 'text' }, record.rev);
      }
      const tab = await store.upsertTab({
        sessionId,
        documentId: record.id,
        pinned: options.pinned ?? false,
        groupId: groupsRef.current[0]?.id ?? null,
      });
      const open: OpenTab = {
        id: tab.id,
        documentId: record.id,
        title: record.title,
        dirty: false,
        pinned: tab.pinned,
        position: tab.position,
        editorType: tab.editorType,
        cursor: null,
        groupId: tab.groupId,
      };
      setTabsAndRef([...tabsRef.current, open]);
      applyRecord(record);
      cursorRef.current = null;
      setActiveTabId(tab.id);
      setSaveState('saved');
    },
    [applyRecord, persist, rememberActiveTab, setTabsAndRef, store, t],
  );

  // -------------------------------------------------- workspaces, folders ---
  const refreshLibrary = useCallback(
    async (workspaceId: string) => {
      const [folderList, docs] = await Promise.all([
        store.listFolders(workspaceId).catch(() => [] as Folder[]),
        store.listDocuments(workspaceId).catch(() => [] as DocumentSummary[]),
      ]);
      setFolders(folderList);
      setWorkspaceDocs(docs);
    },
    [store],
  );
  refreshLibraryRef.current = refreshLibrary;

  /** Switches the visible library and the tabs that belong to it. */
  const openWorkspace = useCallback(
    async (workspaceId: string) => {
      const sessionId = sessionRef.current;
      if (!sessionId) return;
      await persist().catch(() => undefined);
      workspaceRef.current = workspaceId;
      setActiveWorkspaceId(workspaceId);
      void store.setPreference('activeWorkspace', workspaceId);
      await refreshLibrary(workspaceId);

      let storedGroups = await store.listGroups(workspaceId);
      if (storedGroups.length === 0) {
        await store.createGroup({
          workspaceId,
          name: 'Default',
          colorHex: GROUP_PALETTE.blue.light,
          colorToken: 'blue',
          isDefault: true,
        });
        storedGroups = await store.listGroups(workspaceId);
      }
      setGroupsAndRef(storedGroups.map(toGroupView));

      const docs = await store.listDocuments(workspaceId);
      const docIds = new Set(docs.map((doc) => doc.id));

      // Anything the journal holds that never reached a save is offered back.
      const journal = await store.listJournal().catch(() => [] as JournalEntry[]);
      const pending: JournalEntry[] = [];
      for (const entry of journal) {
        const record = docIds.has(entry.documentId) ? await store.getDocument(entry.documentId) : null;
        if (!record) {
          await store.clearJournal(entry.documentId).catch(() => undefined);
          continue;
        }
        if ((record.body?.text ?? '') !== entry.text) pending.push(entry);
      }
      setRecovery(pending);
      const storedTabs = (await store.listTabs(sessionId)).filter((tab) => docIds.has(tab.documentId));
      const open: OpenTab[] = [];
      for (const tab of storedTabs) {
        const record = await store.getDocument(tab.documentId);
        if (!record) continue;
        let cursor: OpenTab['cursor'] = null;
        if (tab.cursorJson) {
          try {
            const parsed = JSON.parse(tab.cursorJson) as { anchor?: number; head?: number };
            cursor = { anchor: parsed.anchor ?? 0, head: parsed.head ?? 0, scrollTop: tab.scrollTop };
          } catch {
            cursor = null;
          }
        }
        open.push({
          id: tab.id,
          documentId: record.id,
          title: record.title,
          dirty: tab.dirty,
          pinned: tab.pinned,
          position: tab.position,
          editorType: tab.editorType,
          cursor,
          groupId: tab.groupId,
        });
      }

      if (open.length === 0) {
        setTabsAndRef([]);
        setActiveTabId(null);
        await addDocument({ seed: docs.length === 0 });
        return;
      }
      setTabsAndRef(open);
      // The note that was open when the app was last left comes back, with its
      // caret; a tab that is gone falls back to the first one that is left.
      const remembered = await store.getPreference<string>('activeTabId').catch(() => null);
      const first = open.find((tab) => tab.id === remembered) ?? sortTabs(open)[0];
      if (first) {
        const record = await store.getDocument(first.documentId);
        if (record) {
          applyRecord(record);
          cursorRef.current = first.cursor;
          setActiveTabId(first.id);
          // The caret is inside the note, so typing works without a click first.
          window.setTimeout(() => codeEditorRef.current?.focus(), 140);
        }
      }
    },
    [addDocument, applyRecord, persist, refreshLibrary, setGroupsAndRef, setTabsAndRef, store],
  );

  const createWorkspace = useCallback(
    async (name: string) => {
      const workspace = await store.createWorkspace({ name });
      setWorkspaces(await store.listWorkspaces());
      await openWorkspace(workspace.id);
    },
    [openWorkspace, store],
  );

  const renameWorkspaceById = useCallback(
    async (id: string, name: string) => {
      await store.renameWorkspace(id, name);
      setWorkspaces(await store.listWorkspaces());
    },
    [store],
  );

  const deleteWorkspaceById = useCallback(
    async (id: string) => {
      await store.deleteWorkspace(id);
      const remaining = await store.listWorkspaces();
      setWorkspaces(remaining);
      if (activeWorkspaceId === id && remaining[0]) await openWorkspace(remaining[0].id);
    },
    [activeWorkspaceId, openWorkspace, store],
  );

  const createFolder = useCallback(
    async (name: string, parentId: string | null) => {
      const workspaceId = workspaceRef.current;
      if (!workspaceId) return;
      await store.createFolder({ workspaceId, name, parentId });
      await refreshLibrary(workspaceId);
    },
    [refreshLibrary, store],
  );

  const renameFolderById = useCallback(
    async (id: string, name: string) => {
      const workspaceId = workspaceRef.current;
      await store.renameFolder(id, name);
      if (workspaceId) await refreshLibrary(workspaceId);
    },
    [refreshLibrary, store],
  );

  const deleteFolderById = useCallback(
    async (id: string) => {
      const workspaceId = workspaceRef.current;
      await store.deleteFolder(id);
      if (workspaceId) await refreshLibrary(workspaceId);
    },
    [refreshLibrary, store],
  );

  const moveDocumentToFolder = useCallback(
    async (documentId: string, folderId: string | null) => {
      const workspaceId = workspaceRef.current;
      await store.setDocumentFolder(documentId, folderId);
      if (workspaceId) await refreshLibrary(workspaceId);
    },
    [refreshLibrary, store],
  );

  const discardJournal = useCallback(async () => {
    for (const entry of recovery) {
      await store.clearJournal(entry.documentId).catch(() => undefined);
    }
    setRecovery([]);
  }, [recovery, store]);

  /** Every note and every uploaded file in the workspace, as one zip. */
  const collectArchive = useCallback(async (): Promise<{ bytes: Uint8Array; count: number } | null> => {
    const workspaceId = workspaceRef.current;
    if (!workspaceId) return null;
    {
      const docs = await store.listDocuments(workspaceId);
      const folders = await store.listFolders(workspaceId).catch(() => [] as Folder[]);
      const folderName = new Map(folders.map((folder) => [folder.id, folder.name]));
      const notes: ArchiveNote[] = [];
      for (const doc of docs) {
        const record = await store.getDocument(doc.id);
        if (!record) continue;
        const list = await store.listAttachments(doc.id).catch(() => [] as Attachment[]);
        const files = [];
        for (const attachment of list) {
          const bytes = await store.getAttachmentBytes(attachment.id).catch(() => null);
          if (!bytes) continue;
          files.push({ filename: attachment.filename, mimeType: attachment.mimeType, bytes });
        }
        notes.push({
          id: doc.id,
          title: record.title,
          editorType: record.body?.format === 'rich' ? 'rich' : 'plain',
          folder: doc.folderId ? folderName.get(doc.folderId) ?? null : null,
          createdAt: doc.createdAt,
          updatedAt: doc.updatedAt,
          text: doc.id === docRef.current?.id ? textRef.current : record.body?.text ?? '',
          files,
        });
      }
      return { bytes: buildArchive(notes), count: notes.length };
    }
  }, [store]);

  const exportArchive = useCallback(async () => {
    setArchiveBusy(true);
    try {
      const built = await collectArchive();
      if (!built) return;
      const blob = new Blob([built.bytes as unknown as BlobPart], { type: 'application/zip' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 10);
      link.href = url;
      link.download = `noto-${stamp}.zip`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      setNotice(t('archive.exported', { count: built.count }));
    } catch {
      setNotice(t('archive.failed'));
    } finally {
      setArchiveBusy(false);
    }
  }, [collectArchive, t]);

  /** The note as a Word file: a real .docx, not HTML renamed. */
  const exportWord = useCallback(() => {
    const name = title.trim() || t('doc.untitled');
    try {
      const bytes = markdownToDocx(name, withoutLeadingTitle(name, textRef.current));
      const blob = new Blob([bytes as unknown as BlobPart], {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = docxFileName(name);
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      setNotice(t('export.wordDone', { name: docxFileName(name) }));
    } catch {
      setNotice(t('export.failed'));
    }
  }, [t, title]);

  /** The print sheet, and the browser's own print dialog on top of it. */
  const printNote = useCallback(() => {
    setPrintOpen(true);
  }, []);

  useEffect(() => {
    if (!printOpen) return;
    const timer = window.setTimeout(() => window.print(), 120);
    const after = () => setPrintOpen(false);
    window.addEventListener('afterprint', after);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('afterprint', after);
    };
  }, [printOpen]);

  /** Writes one copy into the folder the user picked, and remembers when. */
  const runBackup = useCallback(
    async (handle: FileSystemDirectoryHandle | null) => {
      if (!handle) return false;
      setBackupBusy(true);
      try {
        const built = await collectArchive();
        if (!built) return false;
        const name = backupFileName();
        await writeBackupFile(handle, name, built.bytes);
        const now = Date.now();
        setBackupLastAt(now);
        void store.setPreference(BACKUP_LAST_KEY, now).catch(() => undefined);
        setNotice(t('backup.done', { name }));
        return true;
      } catch {
        setNotice(t('backup.failed'));
        return false;
      } finally {
        setBackupBusy(false);
      }
    },
    [collectArchive, store, t],
  );

  /** Picks a folder for the weekly copy, and takes one straight away. */
  const chooseBackupFolder = useCallback(async () => {
    if (!supportsBackup()) {
      setNotice(t('backup.unsupported'));
      return;
    }
    const handle = await pickBackupFolder();
    if (!handle) return;
    setBackupHandle(handle);
    void store.setPreference(BACKUP_FOLDER_KEY, handle).catch(() => undefined);
    const state = await backupPermission(handle);
    setBackupState(state);
    if (state === 'granted') await runBackup(handle);
  }, [runBackup, store, t]);

  /** Lets the app write into the folder again, from the banner's own click. */
  const allowBackup = useCallback(async () => {
    if (!backupHandle) {
      await chooseBackupFolder();
      return;
    }
    const state = await requestBackupPermission(backupHandle);
    setBackupState(state);
    if (state === 'granted') {
      await runBackup(backupHandle);
      return;
    }
    // The browser can refuse without a fresh click; say so rather than sit silent.
    setNotice(t('backup.denied', { name: backupHandle.name }));
  }, [backupHandle, chooseBackupFolder, runBackup, t]);

  /** Puts an archive back: one note per entry, with the files it carried. */
  const importArchive = useCallback(
    async (file: File) => {
      const workspaceId = workspaceRef.current;
      if (!workspaceId) return;
      setArchiveBusy(true);
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const archive = readArchive(bytes);
        let created = 0;
        let first: string | null = null;
        for (const note of archive.notes) {
          const record = await store.createDocument({ workspaceId, title: note.title || t('doc.untitled') });
          await store.saveBody(
            record.id,
            { text: note.text, format: note.editorType === 'rich' ? 'rich' : 'text' },
            record.rev,
          );
          for (const attachment of note.files) {
            await store
              .addAttachment({
                documentId: record.id,
                filename: attachment.filename,
                mimeType: attachment.mimeType,
                bytes: attachment.bytes,
              })
              .catch(() => undefined);
          }
          created += 1;
          if (!first) first = record.id;
        }
        await refreshLibraryRef.current(workspaceId);
        setNotice(t('archive.imported', { count: created }));
        if (first) await openDocumentByIdRef.current?.(first);
      } catch {
        setNotice(t('archive.failed'));
      } finally {
        setArchiveBusy(false);
      }
    },
    [store, t],
  );

  /** Reads one file's text in the background. The file is already stored and
   * visible; this only fills the index that search reads, and it says so while
   * it works instead of holding the upload up.
   */
  const indexFile = useCallback(
    async (attachment: { id: string; filename: string; mimeType: string }) => {
      if (indexingRef.current.has(attachment.id)) return;
      const existing = fileTextRef.current[attachment.id];
      if (existing && (existing.state === 'ready' || existing.state === 'empty' || existing.state === 'failed')) return;
      if (!isIndexableFile(attachment.mimeType, attachment.filename)) {
        const entry = await readFileText(store, attachment);
        setFileText((current) => {
          const next = { ...current, [attachment.id]: entry };
          fileTextRef.current = next;
          void saveFileTextIndex(store, next);
          return next;
        });
        return;
      }
      indexingRef.current.add(attachment.id);
      setFileText((current) => {
        const next = {
          ...current,
          [attachment.id]: { state: 'pending' as const, text: '', kind: null, pages: null, recognised: false, updatedAt: Date.now() },
        };
        fileTextRef.current = next;
        return next;
      });
      try {
        const entry = await readFileText(store, attachment);
        setFileText((current) => {
          const next = { ...current, [attachment.id]: entry };
          fileTextRef.current = next;
          void saveFileTextIndex(store, next);
          return next;
        });
      } finally {
        indexingRef.current.delete(attachment.id);
      }
    },
    [store],
  );

  indexFileRef.current = indexFile;

  /** Reads every note's title and text, with the open one as it stands now. */
  const openSearch = useCallback(async () => {
    setSearchOpen(true);
    setSearchBusy(true);
    try {
      const workspaceId = workspaceRef.current;
      const docs = workspaceId ? await store.listDocuments(workspaceId) : [];
      const notes: { id: string; title: string; text: string }[] = [];
      const files: { id: string; title: string; text: string; noteId: string; noteTitle: string }[] = [];
      const index = { ...fileTextRef.current };
      for (const doc of docs) {
        const record = await store.getDocument(doc.id);
        if (!record) continue;
        const live = doc.id === docRef.current?.id ? textRef.current : record.body?.text ?? '';
        notes.push({ id: doc.id, title: record.title, text: live });
        // A file's text is read once and kept, so this only reads what is new.
        const list = await store.listAttachments(doc.id).catch(() => [] as Attachment[]);
        for (const attachment of list) {
          const entry = index[attachment.id];
          if (!entry || entry.state === 'failed' || entry.state === 'empty') {
            void indexFile(attachment);
            continue;
          }
          if (entry.state === 'pending') continue;
          if (entry.text.length === 0) continue;
          files.push({
            id: `file:${attachment.id}`,
            title: attachment.filename,
            text: entry.text,
            noteId: doc.id,
            noteTitle: record.title,
          });
        }
      }
      setSearchCorpus(notes);
      setSearchFiles(files);
    } catch {
      setSearchCorpus([]);
    } finally {
      setSearchBusy(false);
    }
  }, [store]);

  const openDocumentById = useCallback(
    async (documentId: string) => {
      const existing = tabsRef.current.find((tab) => tab.documentId === documentId);
      if (existing) {
        await openTab(existing.id);
        setLibraryOpen(false);
        return;
      }
      const record = await store.getDocument(documentId);
      if (!record) return;
      const sessionId = sessionRef.current;
      if (!sessionId) return;
      const lastPosition = tabsRef.current.map((tab) => tab.position).sort().pop();
      const tab = await store.upsertTab({
        sessionId,
        documentId,
        position: lastPosition ? positionAfter(lastPosition) : undefined,
        editorType: record.body?.format === 'rich' ? 'rich' : 'plain',
      });
      setTabsAndRef([
        ...tabsRef.current,
        {
          id: tab.id,
          documentId: record.id,
          title: record.title,
          dirty: false,
          pinned: tab.pinned,
          position: tab.position,
          editorType: tab.editorType,
          cursor: null,
          groupId: tab.groupId,
        },
      ]);
      await openTab(tab.id);
      setLibraryOpen(false);
    },
    [openTab, setTabsAndRef, store],
  );

  const searchResults = useMemo(
    () => rankResults(searchNotes(searchCorpus, searchQuery), searchQuery),
    [searchCorpus, searchQuery],
  );

  const searchRows = useMemo(() => {
    const rows: SearchRow[] = [];
    for (const result of searchResults) {
      if (result.matches.length === 0) {
        rows.push({
          key: `${result.noteId}:title`,
          noteId: result.noteId,
          title: result.title,
          index: 0,
          total: 0,
          titleMatch: true,
          snippet: null,
        });
        continue;
      }
      result.matches.slice(0, 40).forEach((match, index) => {
        rows.push({
          key: `${result.noteId}:${index}`,
          noteId: result.noteId,
          title: result.title,
          index,
          total: result.matches.length,
          titleMatch: false,
          snippet: makeSnippet(result.text, match),
        });
      });
    }
    for (const file of searchFiles) {
      const matches = findMatches(file.text, searchQuery);
      matches.slice(0, 20).forEach((match, index) => {
        rows.push({
          key: `file:${file.id}:${index}`,
          noteId: file.noteId,
          title: file.noteTitle,
          index,
          total: matches.length,
          titleMatch: false,
          snippet: makeSnippet(file.text, match),
          kind: 'file',
          file: file.title,
          fileId: file.id,
        });
      });
    }
    return rows.slice(0, 200);
  }, [searchFiles, searchQuery, searchResults]);

  /** Opens the note a result is in, then puts the caret on that hit. */
  const pickSearchRow = useCallback(
    async (row: SearchRow) => {
      setSearchOpen(false);
      const result = searchResults.find((candidate) => candidate.noteId === row.noteId);
      const tab = tabsRef.current.find((candidate) => candidate.documentId === row.noteId);
      if (tab && tab.editorType === 'rich') {
        // The hits are offsets in the markdown, so the note is read as its text.
        await applyEditorSwitchRef.current?.(tab.id, 'plain', { normalise: true });
      }
      await openDocumentById(row.noteId);
      if (row.kind === 'file' && row.fileId) {
        setFileView({
          attachmentId: row.fileId.replace(/^file:/, ''),
          filename: row.file ?? '',
          noteId: row.noteId,
          noteTitle: row.title,
          index: row.index,
        });
        return;
      }
      setHitState({ documentId: row.noteId, matches: result?.matches ?? [], index: row.index });
    },
    [openDocumentById, searchResults],
  );

  useEffect(() => {
    if (!activeTabId) return;
    void store.setPreference('activeTabId', activeTabId).catch(() => undefined);
  }, [activeTabId, store]);

  useEffect(() => {
    void loadFileTextIndex(store)
      .then((index) => {
        fileTextRef.current = index;
        setFileText(index);
      })
      .catch(() => undefined);
  }, [store]);

  useEffect(() => {
    if (!hitState) return;
    const tab = tabsRef.current.find((candidate) => candidate.id === activeTabRef.current);
    if (!tab || tab.documentId !== hitState.documentId) return;
    const match = hitState.matches[hitState.index];
    if (!match) return;
    // The editor mounts with the note, so the hit is placed after it is there.
    const timer = window.setTimeout(() => codeEditorRef.current?.reveal(match.start, match.end), 80);
    return () => window.clearTimeout(timer);
  }, [hitState, activeTabId, text]);

  const stepHit = useCallback((delta: number) => {
    setHitState((current) => {
      if (!current || current.matches.length === 0) return current;
      const next = (current.index + delta + current.matches.length) % current.matches.length;
      return { ...current, index: next };
    });
  }, []);

  openDocumentByIdRef.current = openDocumentById;

  const closeTabById = useCallback(
    async (tabId: string) => {
      const tab = tabsRef.current.find((candidate) => candidate.id === tabId);
      if (!tab) return;
      if (tabId === activeTabRef.current) {
        await persist().catch(() => undefined);
        await rememberActiveTab();
      }
      closedRef.current.push({
        documentId: tab.documentId,
        title: tab.title,
        position: tab.position,
        pinned: tab.pinned,
        editorType: tab.editorType,
      } satisfies ClosedTabRecord);
      setCanReopen(true);
      await store.deleteTab(tabId);
      const remaining = tabsRef.current.filter((candidate) => candidate.id !== tabId);
      setTabsAndRef(remaining);
      if (activeTabRef.current === tabId) {
        const next = remaining[0];
        if (next) {
          await openTab(next.id);
        } else {
          docRef.current = null;
          cursorRef.current = null;
          setActiveTabId(null);
          setText('');
          setTitle('');
          setSaveState('saved');
        }
      }
    },
    [openTab, persist, rememberActiveTab, setTabsAndRef, store],
  );

  const reopenClosed = useCallback(async () => {
    const record = closedRef.current.pop();
    setCanReopen(closedRef.current.size > 0);
    if (!record) return;
    const sessionId = sessionRef.current;
    if (!sessionId) return;
    const document = await store.getDocument(record.documentId);
    if (!document) return;
    const tab = await store.upsertTab({
      sessionId,
      documentId: record.documentId,
      position: record.position,
      pinned: record.pinned,
      groupId: groupsRef.current[0]?.id ?? null,
    });
    setTabsAndRef([
      ...tabsRef.current,
      {
        id: tab.id,
        documentId: record.documentId,
        title: document.title,
        dirty: false,
        pinned: tab.pinned,
        position: tab.position,
        editorType: tab.editorType,
        cursor: null,
        groupId: tab.groupId,
      },
    ]);
    await openTab(tab.id);
  }, [openTab, setTabsAndRef, store]);

  const togglePin = useCallback(
    async (tabId: string) => {
      const tab = tabsRef.current.find((candidate) => candidate.id === tabId);
      if (!tab) return;
      const updated = await store.upsertTab({
        id: tab.id,
        sessionId: sessionRef.current ?? '',
        documentId: tab.documentId,
        groupId: tab.groupId,
        position: tab.position,
        pinned: !tab.pinned,
        editorType: tab.editorType as Tab['editorType'],
        cursorJson: tab.cursor ? JSON.stringify({ anchor: tab.cursor.anchor, head: tab.cursor.head }) : null,
        scrollTop: tab.cursor?.scrollTop ?? 0,
        dirty: tab.dirty,
      });
      setTabsAndRef(
        tabsRef.current.map((candidate) =>
          candidate.id === tabId ? { ...candidate, pinned: updated.pinned } : candidate,
        ),
      );
    },
    [setTabsAndRef, store],
  );

  const renameTab = useCallback(
    async (tabId: string, nextTitle: string) => {
      const tab = tabsRef.current.find((candidate) => candidate.id === tabId);
      if (!tab) return;
      const trimmed = nextTitle.trim();
      if (!trimmed || trimmed === tab.title) return;
      await store.renameDocument(tab.documentId, trimmed);
      if (tabId === activeTabRef.current) {
        titleRef.current = trimmed;
        setTitle(trimmed);
      }
      setTabsAndRef(
        tabsRef.current.map((candidate) => (candidate.id === tabId ? { ...candidate, title: trimmed } : candidate)),
      );
    },
    [setTabsAndRef, store],
  );

  const reorderTab = useCallback(
    async (tabId: string, targetIndex: number) => {
      const buckets = groupTabs(tabsRef.current, groupsRef.current);
      const visible = buckets.flatMap((bucket) => (bucket.group?.collapsed ? [] : bucket.tabs));
      const plan = planReorder(visible, tabId, targetIndex, positionBetween);
      const change = plan[0];
      if (!change) return;
      const tab = tabsRef.current.find((candidate) => candidate.id === tabId);
      if (!tab) return;
      await store.upsertTab({
        id: tab.id,
        sessionId: sessionRef.current ?? '',
        documentId: tab.documentId,
        groupId: tab.groupId,
        position: change.position,
        pinned: tab.pinned,
        editorType: tab.editorType as Tab['editorType'],
        cursorJson: tab.cursor ? JSON.stringify({ anchor: tab.cursor.anchor, head: tab.cursor.head }) : null,
        scrollTop: tab.cursor?.scrollTop ?? 0,
        dirty: tab.dirty,
      });
      setTabsAndRef(
        tabsRef.current.map((candidate) =>
          candidate.id === tabId ? { ...candidate, position: change.position } : candidate,
        ),
      );
    },
    [setTabsAndRef, store],
  );

  const duplicateTab = useCallback(
    async (tabId: string) => {
      const tab = tabsRef.current.find((candidate) => candidate.id === tabId);
      if (!tab) return;
      await persist().catch(() => undefined);
      const source = await store.getDocument(tab.documentId);
      if (!source) return;
      const base = source.title || t('doc.untitled');
      const copyTitle = locale === 'ar' ? `${base} - نسخة` : `${base} copy`;
      await addDocument({ text: source.body?.text ?? '', title: copyTitle });
    },
    [addDocument, locale, persist, store, t],
  );

  const toGroupView = (group: TabGroup): GroupView => ({
    id: group.id,
    name: group.name,
    colorHex: group.colorHex,
    colorToken: group.colorToken,
    icon: group.icon,
    collapsed: group.collapsed,
    pinned: group.pinned,
    position: group.position,
  });

  const createGroup = useCallback(async () => {
    const workspaceId = workspaceRef.current;
    if (!workspaceId) return;
    const tokens = Object.keys(GROUP_PALETTE) as Array<keyof typeof GROUP_PALETTE>;
    const token = tokens[groupsRef.current.length % tokens.length] ?? 'blue';
    const group = await store.createGroup({
      workspaceId,
      name: `${t('action.newGroup')} ${groupsRef.current.length + 1}`,
      colorHex: GROUP_PALETTE[token].light,
      colorToken: token,
    });
    setGroupsAndRef([...groupsRef.current, toGroupView(group)]);
    const active = activeTabRef.current;
    if (active) await moveTabToGroupRef.current(active, group.id);
  }, [setGroupsAndRef, store, t]);

  const moveTabToGroup = useCallback(
    async (tabId: string, groupId: string | null) => {
      const tab = tabsRef.current.find((candidate) => candidate.id === tabId);
      if (!tab || tab.groupId === groupId) return;
      await store.upsertTab({
        id: tab.id,
        sessionId: sessionRef.current ?? '',
        documentId: tab.documentId,
        groupId,
        position: tab.position,
        pinned: tab.pinned,
        editorType: tab.editorType as Tab['editorType'],
        cursorJson: tab.cursor ? JSON.stringify({ anchor: tab.cursor.anchor, head: tab.cursor.head }) : null,
        scrollTop: tab.cursor?.scrollTop ?? 0,
        dirty: tab.dirty,
      });
      setTabsAndRef(tabsRef.current.map((candidate) => (candidate.id === tabId ? { ...candidate, groupId } : candidate)));
    },
    [setTabsAndRef, store],
  );
  const moveTabToGroupRef = useRef(moveTabToGroup);
  moveTabToGroupRef.current = moveTabToGroup;

  const updateGroup = useCallback(
    async (id: string, patch: { name?: string; colorHex?: string; colorToken?: string; icon?: string; collapsed?: boolean; pinned?: boolean }) => {
      const updated = await store.updateGroup(id, patch);
      setGroupsAndRef(groupsRef.current.map((group) => (group.id === id ? toGroupView(updated) : group)));
    },
    [setGroupsAndRef, store],
  );

  const deleteGroup = useCallback(
    async (id: string) => {
      await store.deleteGroup(id);
      setGroupsAndRef(groupsRef.current.filter((group) => group.id !== id));
      setTabsAndRef(
        tabsRef.current.map((candidate) => (candidate.groupId === id ? { ...candidate, groupId: null } : candidate)),
      );
    },
    [setGroupsAndRef, setTabsAndRef, store],
  );

  const closeMany = useCallback(
    async (ids: string[]) => {
      for (const id of ids) await closeTabById(id);
    },
    [closeTabById],
  );

  // Boot: workspace, session, preferences, tabs.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const fallback = await store.ensureDefaultWorkspace();
        const storedWorkspaces = await store.listWorkspaces();
        setWorkspaces(storedWorkspaces.length > 0 ? storedWorkspaces : [fallback]);
        const remembered = await store.getPreference<string>('activeWorkspace');
        const chosen = storedWorkspaces.find((item) => item.id === remembered) ?? fallback;
        const session = await store.getActiveSession();
        sessionRef.current = session.id;
        const preferences = await store.getPreference<UiPreferences>('ui');
        if (preferences?.theme) setTheme(preferences.theme);
        if (preferences?.locale === 'ar' || preferences?.locale === 'en') setLocale(preferences.locale);
        if (typeof preferences?.wordWrap === 'boolean') setWordWrap(preferences.wordWrap);
        prefLoadedRef.current = true;
        await openWorkspace(chosen.id);
        if (cancelled) return;
        void store.countPendingSyncOperations().then(setSyncPending).catch(() => undefined);
        setReady(true);
        return;
      } catch (error) {
        if (!cancelled) setBootError(String(error));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [openWorkspace, store]);

  // Theme: app-level only, never a document background.
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const resolved = theme === 'system' ? (media.matches ? 'dark' : 'light') : theme;
      document.documentElement.dataset.theme = resolved;
      setResolvedTheme(resolved);
    };
    apply();
    if (theme !== 'system') return;
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);

  // Language: direction and lang attribute.
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = dir;
  }, [dir, locale]);

  useEffect(() => {
    try {
      window.localStorage.setItem(ZOOM_KEY, String(textZoom));
    } catch {
      /* private mode: the zoom still applies for this session */
    }
  }, [textZoom]);

  useEffect(() => {
    try {
      window.localStorage.setItem(DIR_KEY, dirOverride);
    } catch {
      /* private mode: the direction still applies for this session */
    }
  }, [dirOverride]);

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_KEY, sidebarOpen ? 'shown' : 'hidden');
    } catch {
      /* private mode: the sidebar still toggles for this session */
    }
  }, [sidebarOpen]);

  useEffect(() => onInstallAvailable(setCanInstall), []);

  useEffect(() => {
    if (platform !== 'web') return;
    watchForUpdates(() => setUpdateReady(true));
  }, [platform]);

  useEffect(() => {
    if (!prefLoadedRef.current) return;
    void store.setPreference('ui', { theme, locale, wordWrap });
  }, [theme, locale, wordWrap, store]);

  const saveNow = useCallback(() => {
    void persist().catch((error: unknown) => console.error('NOTO save failed', error));
  }, [persist]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const hit = resolveShortcut({
        code: event.code,
        key: event.key,
        ctrl: event.ctrlKey,
        meta: event.metaKey,
        alt: event.altKey,
        shift: event.shiftKey,
      });
      if (!hit) return;
      switch (hit.action) {
        case 'view.zoomIn':
          event.preventDefault();
          setTextZoom((current) => clampZoom(current + ZOOM_STEP));
          break;
        case 'view.zoomOut':
          event.preventDefault();
          setTextZoom((current) => clampZoom(current - ZOOM_STEP));
          break;
        case 'view.zoomReset':
          event.preventDefault();
          setTextZoom(1);
          break;
        case 'view.quick':
          event.preventDefault();
          setQuickRequest((current) => current + 1);
          break;
        case 'view.direction':
          event.preventDefault();
          setDirOverride((current) => {
            const now = current === 'auto' ? directionFor(localeRef.current) : current;
            return now === 'rtl' ? 'ltr' : 'rtl';
          });
          break;
        case 'view.sidebar':
          event.preventDefault();
          setSidebarOpen((current) => !current);
          break;
        case 'document.new':
          event.preventDefault();
          void addDocument({});
          break;
        case 'document.reopen':
          event.preventDefault();
          void reopenClosed();
          break;
        case 'document.close':
          if (activeTabRef.current) {
            event.preventDefault();
            void closeTabById(activeTabRef.current);
          }
          break;
        case 'document.save':
          event.preventDefault();
          saveNow();
          break;
        case 'document.pin':
          if (activeTabRef.current) {
            event.preventDefault();
            void togglePin(activeTabRef.current);
          }
          break;
        case 'tab.next':
        case 'tab.previous': {
          event.preventDefault();
          const next = nextActiveId(tabsRef.current, activeTabRef.current, hit.action === 'tab.previous' ? -1 : 1);
          if (next) void openTab(next);
          break;
        }
        case 'tab.select': {
          const target = shortcutIndexToId(tabsRef.current, hit.index ?? 1);
          if (target) {
            event.preventDefault();
            void openTab(target);
          }
          break;
        }
        default:
          break;
      }
    };
    const onSearchKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || !event.shiftKey || event.code !== 'KeyF') return;
      event.preventDefault();
      void openSearch();
    };
    const onScreenshotKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || !event.shiftKey || event.altKey || event.code !== 'KeyV') return;
      event.preventDefault();
      void pasteScreenshotRef.current();
    };
    window.addEventListener('keydown', onScreenshotKey, true);
    const onPaletteKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.code !== 'KeyK') return;
      event.preventDefault();
      openPaletteRef.current();
    };
    window.addEventListener('keydown', onPaletteKey, true);
    window.addEventListener('keydown', onSearchKey, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onScreenshotKey, true);
      window.removeEventListener('keydown', onPaletteKey, true);
      window.removeEventListener('keydown', onSearchKey, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [addDocument, closeTabById, openTab, reopenClosed, saveNow, togglePin]);

  /** Where the caret is in the code view, which is where a table action lands. */
  const plainCaret = useCallback(() => cursorRef.current?.head ?? textRef.current.length, []);

  /** A table action in the code view is an edit of the markdown itself. */
  const runPlainTableOp = useCallback(
    (op: TableOp) => {
      const result = applyTableOp(textRef.current, plainCaret(), op);
      if (!result) {
        setNotice(t('notice.notInTable'));
        return;
      }
      // The edit goes through the editor itself, so the document, the caret
      // and the saved text all move together with no second render in between.
      codeEditorRef.current?.applyText(result.text, result.caret);
    },
    [plainCaret, t],
  );

  /** One table action, whichever view is open. */
  const runTableAction = useCallback(
    (action: TableAction) => {
      const rich = tabsRef.current.find((tab) => tab.id === activeTabRef.current)?.editorType === 'rich';
      if (rich) {
        if (!richEditorRef.current?.tableAction(action)) setNotice(t('notice.notInTable'));
        return;
      }
      runPlainTableOp(TABLE_OP[action]);
    },
    [runPlainTableOp, t],
  );

  const insertTable = useCallback(
    (rows: number, columns: number) => {
      const rich = tabsRef.current.find((tab) => tab.id === activeTabRef.current)?.editorType === 'rich';
      if (rich) {
        richEditorRef.current?.insertTable(rows, columns);
        return;
      }
      // The caret starts in the first header cell, so the next table action
      // applies to the table that was just made.
      codeEditorRef.current?.insertBlock(emptyTable(rows, columns), 2);
    },
    [],
  );

  const registry = useMemo(() => {
    const r = new CommandRegistry();
    const tabsNow = () => tabsRef.current;
    r.register({ id: 'tab.close', scope: 'tab', titleKey: 'action.closeTab', enabled: () => true,
      run: (ctx) => void closeTabById(ctx.tabId) });
    r.register({ id: 'tab.closeOthers', scope: 'tab', titleKey: 'action.closeOthers',
      enabled: () => tabsNow().length > 1,
      run: (ctx) => void closeMany(planCloseOthers(tabsNow(), ctx.tabId)) });
    r.register({ id: 'tab.closeToRight', scope: 'tab', titleKey: 'action.closeToRight',
      enabled: (ctx) => planCloseToRight(tabsNow(), ctx.tabId).length > 0,
      run: (ctx) => void closeMany(planCloseToRight(tabsNow(), ctx.tabId)) });
    r.register({ id: 'tab.pin', scope: 'tab', titleKey: 'action.pin', enabled: (ctx) => !ctx.pinned,
      run: (ctx) => void togglePin(ctx.tabId) });
    r.register({ id: 'tab.unpin', scope: 'tab', titleKey: 'action.unpin', enabled: (ctx) => ctx.pinned,
      run: (ctx) => void togglePin(ctx.tabId) });
    r.register({ id: 'tab.rename', scope: 'tab', titleKey: 'action.rename', enabled: () => true,
      run: (ctx) => setRenameRequestId(ctx.tabId) });
    r.register({ id: 'tab.duplicate', scope: 'tab', titleKey: 'action.duplicate', enabled: () => true,
      run: (ctx) => void duplicateTab(ctx.tabId) });
    r.register({ id: 'tab.moveToGroup', scope: 'tab', titleKey: 'action.moveToGroup',
      enabled: () => groupsRef.current.length > 0, run: () => undefined,
      children: (ctx) => [
        ...groupsRef.current.map((group) => `tab.moveTo.${group.id}`),
        ...(ctx.groupId ? ['tab.moveTo.none'] : []),
      ] });
    for (const group of groupsRef.current) {
      r.register({ id: `tab.moveTo.${group.id}`, scope: 'tab', titleKey: group.name,
        enabled: (ctx) => ctx.groupId !== group.id,
        run: (ctx) => void moveTabToGroup(ctx.tabId, group.id) });
    }
    r.register({ id: 'tab.moveTo.none', scope: 'tab', titleKey: 'action.ungroup', enabled: () => true,
      run: (ctx) => void moveTabToGroup(ctx.tabId, null) });
    r.register({ id: 'group.collapse', scope: 'tabGroup', titleKey: 'action.collapseGroup', enabled: () => true,
      run: (ctx) => void updateGroup(ctx.groupId, { collapsed: true }) });
    r.register({ id: 'group.expand', scope: 'tabGroup', titleKey: 'action.expandGroup', enabled: () => true,
      run: (ctx) => void updateGroup(ctx.groupId, { collapsed: false }) });
    r.register({ id: 'group.pin', scope: 'tabGroup', titleKey: 'action.pinGroup', enabled: () => true,
      run: (ctx) => void updateGroup(ctx.groupId, { pinned: true }) });
    r.register({ id: 'group.unpin', scope: 'tabGroup', titleKey: 'action.unpinGroup', enabled: () => true,
      run: (ctx) => void updateGroup(ctx.groupId, { pinned: false }) });
    r.register({ id: 'group.color', scope: 'tabGroup', titleKey: 'action.groupColor', enabled: () => true,
      run: () => undefined, children: () => Object.keys(GROUP_PALETTE).map((token) => `group.color.${token}`) });
    for (const token of Object.keys(GROUP_PALETTE) as Array<keyof typeof GROUP_PALETTE>) {
      r.register({ id: `group.color.${token}`, scope: 'tabGroup', titleKey: token, enabled: () => true,
        run: (ctx) => void updateGroup(ctx.groupId, { colorToken: token, colorHex: GROUP_PALETTE[token][resolvedTheme] }) });
    }
    r.register({ id: 'group.delete', scope: 'tabGroup', titleKey: 'action.deleteGroup', danger: true,
      enabled: () => groupsRef.current.length > 1,
      run: (ctx) => void deleteGroup(ctx.groupId) });
    // The right-click menu is four short groups and one loose action, not a list
    // of every command. A group header runs nothing: it opens its own submenu.
    const menuGroup = (id: string, titleKey: string) =>
      r.register({ id, scope: 'editor', titleKey, enabled: () => true, run: () => undefined });
    // A new note is the one thing the menu should reach without leaving the page.
    r.register({ id: 'document.new', scope: 'editor', titleKey: 'action.newDocument', enabled: () => true,
      run: () => void addDocument({}) });
    menuGroup('editor.menu.edit', 'menu.group.edit');
    menuGroup('editor.menu.table', 'menu.group.table');
    menuGroup('editor.menu.text', 'menu.group.text');
    menuGroup('editor.menu.view', 'menu.group.view');
    r.register({ id: 'document.appearance', scope: 'editor', titleKey: 'action.appearance', enabled: () => true, group: 'editor.menu.text',
      run: () => setAppearanceOpen(true) });
    r.register({ id: 'editor.switchType', scope: 'editor', group: 'editor.menu.view', titleKey: 'action.changeEditorType', enabled: () => true,
      run: () => { const id = activeTabRef.current; if (id) void switchEditorTypeRef.current(id); } });
    r.register({ id: 'editor.selectAll', scope: 'editor', group: 'editor.menu.edit', titleKey: 'action.selectAll', enabled: () => true,
      run: () => { document.execCommand('selectAll'); } });
    r.register({ id: 'editor.copy', scope: 'editor', group: 'editor.menu.edit', titleKey: 'action.copy', enabled: (ctx) => ctx.hasSelection,
      run: () => { document.execCommand('copy'); } });
    r.register({ id: 'editor.cut', scope: 'editor', group: 'editor.menu.edit', titleKey: 'action.cut', enabled: (ctx) => ctx.hasSelection,
      run: () => { document.execCommand('cut'); } });
    r.register({ id: 'editor.paste', scope: 'editor', group: 'editor.menu.edit', titleKey: 'action.paste', enabled: () => true,
      run: () => { void pasteFromClipboard(); } });
    r.register({ id: 'editor.pasteImage', scope: 'editor', group: 'editor.menu.edit', titleKey: 'action.pasteImage', enabled: () => true,
      run: () => { void pasteImageFromClipboard(); } });
    // Tables: insert from a preset or from the dialog, then the row and column
    // actions, which only make sense with the caret inside a table.
    const TABLE_PRESETS: Array<[number, number]> = [[2, 2], [3, 3], [4, 4], [2, 4], [4, 2]];
    r.register({ id: 'editor.insertTable', scope: 'editor', group: 'editor.menu.table', titleKey: 'action.insertTable',
      enabled: () => true, run: () => setTableDialog({ rows: 3, columns: 3 }) });
    for (const [rows, columns] of TABLE_PRESETS) {
      r.register({ id: `editor.insertTable.${rows}x${columns}`, scope: 'editor', group: 'editor.menu.table',
        titleKey: `table.preset.${rows}x${columns}`, enabled: () => true, run: () => insertTable(rows, columns) });
    }
    r.register({ id: 'editor.insertTable.custom', scope: 'editor', group: 'editor.menu.table', titleKey: 'table.custom',
      enabled: () => true, run: () => setTableDialog({ rows: 3, columns: 3 }) });
    const tableActions: Array<[TableAction, string]> = [
      ['addRowBefore', 'action.tableAddRowBefore'],
      ['addRowAfter', 'action.tableAddRowAfter'],
      ['deleteRow', 'action.tableDeleteRow'],
      ['addColumnBefore', 'action.tableAddColumnBefore'],
      ['addColumnAfter', 'action.tableAddColumnAfter'],
      ['deleteColumn', 'action.tableDeleteColumn'],
      ['deleteTable', 'action.tableDeleteTable'],
    ];
    for (const [action, titleKey] of tableActions) {
      r.register({
        id: `editor.table.${action}`,
        scope: 'editor',
        group: 'editor.menu.table',
        titleKey,
        danger: action === 'deleteTable' || action === 'deleteRow' || action === 'deleteColumn',
        enabled: (ctx) => ctx.inTable,
        disabledReason: () => t('notice.notInTable'),
        run: () => runTableAction(action),
      });
    }
    // A checklist is one press away: the box, then the item, on the caret's line.
    r.register({ id: 'editor.checklist', scope: 'editor', titleKey: 'action.insertChecklist',
      enabled: () => tabsRef.current.find((tab) => tab.id === activeTabRef.current)?.editorType !== 'rich',
      run: () => { codeEditorRef.current?.insertBlock('- [ ] ', 6); } });
    r.register({ id: 'editor.undo', scope: 'editor', group: 'editor.menu.edit', titleKey: 'action.undo', enabled: () => true,
      run: () => { document.execCommand('undo'); } });
    r.register({ id: 'editor.redo', scope: 'editor', group: 'editor.menu.edit', titleKey: 'action.redo', enabled: () => true,
      run: () => { document.execCommand('redo'); } });
    r.register({ id: 'editor.copyMarkdown', scope: 'editor', group: 'editor.menu.edit', titleKey: 'action.copyMarkdown', enabled: () => true,
      run: () => { void navigator.clipboard.writeText(textRef.current).then(() => setNotice(t('notice.copied'))).catch(() => undefined); } });
    r.register({ id: 'editor.bigger', scope: 'editor', group: 'editor.menu.text', titleKey: 'action.zoomIn', enabled: () => true,
      run: () => setTextZoom((current) => clampZoom(current + ZOOM_STEP)) });
    r.register({ id: 'editor.smaller', scope: 'editor', group: 'editor.menu.text', titleKey: 'action.zoomOut', enabled: () => true,
      run: () => setTextZoom((current) => clampZoom(current - ZOOM_STEP)) });
    r.register({ id: 'editor.quick', scope: 'editor', group: 'editor.menu.text', titleKey: 'quick.title', enabled: () => true,
      run: () => setQuickRequest((current) => current + 1) });
    r.register({ id: 'editor.direction', scope: 'editor', group: 'editor.menu.text', titleKey: 'action.flipDirection', enabled: () => true,
      run: () => setDirOverride((current) => (current === 'rtl' ? 'ltr' : 'rtl')) });
    r.register({ id: 'editor.sidebar', scope: 'editor', group: 'editor.menu.view', titleKey: 'sidebar.title', enabled: () => true,
      run: () => setSidebarOpen((current) => !current) });
    return r;
  }, [closeMany, closeTabById, deleteGroup, duplicateTab, insertTable, moveTabToGroup, resolvedTheme, runTableAction, t, togglePin, updateGroup]);

  const applyEditorSwitch = useCallback(
    async (tabId: string, nextType: 'rich' | 'plain', options: { normalise?: boolean } = {}) => {
      const tab = tabsRef.current.find((candidate) => candidate.id === tabId);
      if (!tab) return;
      await persist().catch(() => undefined);
      if (nextType === 'rich') {
        const snapshot = richRef.current;
        const projection = snapshot ? richToMarkdown(snapshot) : null;
        const kept = snapshot && projection === textRef.current ? snapshot : markdownToRich(textRef.current);
        richRef.current = options.normalise ? fitRichDocument(kept) : kept;
        if (options.normalise) {
          // The user accepted the simplification, so the text matches the rich
          // view from here on instead of drifting until the first edit.
          textRef.current = richToMarkdown(richRef.current);
          setText(textRef.current);
        }
      }
      await store.upsertTab({
        id: tab.id,
        sessionId: sessionRef.current ?? '',
        documentId: tab.documentId,
        groupId: tab.groupId,
        position: tab.position,
        pinned: tab.pinned,
        editorType: nextType,
        cursorJson: tab.cursor ? JSON.stringify({ anchor: tab.cursor.anchor, head: tab.cursor.head }) : null,
        scrollTop: tab.cursor?.scrollTop ?? 0,
        dirty: tab.dirty,
      });
      setTabsAndRef(tabsRef.current.map((candidate) => (candidate.id === tabId ? { ...candidate, editorType: nextType } : candidate)));
      setEditorKey((key) => key + 1);
      setSaveState('unsaved');
      scheduleSave();
    },
    [persist, scheduleSave, setTabsAndRef, store],
  );

  const switchEditorType = useCallback(
    async (tabId: string) => {
      const tab = tabsRef.current.find((candidate) => candidate.id === tabId);
      if (!tab) return;
      const nextType = tab.editorType === 'rich' ? 'plain' : 'rich';
      if (nextType === 'rich') {
        // Code to rich can change the text: ask before it happens, never after.
        const reasons = richSwitchWarnings(textRef.current);
        if (reasons.length > 0) {
          setSwitchAsk({ tabId, reasons });
          return;
        }
      }
      await applyEditorSwitch(tabId, nextType);
    },
    [applyEditorSwitch],
  );
  switchEditorTypeRef.current = switchEditorType;
  applyEditorSwitchRef.current = applyEditorSwitch;

  const restoreJournal = useCallback(async () => {
    const entries = recovery;
    for (const entry of entries) {
      const record = await store.getDocument(entry.documentId);
      if (!record) continue;
      await store
        .saveBody(
          entry.documentId,
          {
            text: entry.text,
            richJson: entry.richJson,
            format: entry.format === 'rich' ? 'rich' : 'text',
            richStale: false,
          },
          record.rev,
        )
        .catch(() => undefined);
      await store.clearJournal(entry.documentId).catch(() => undefined);
    }
    setRecovery([]);
    const activeId = activeDocumentIdRef.current;
    if (activeId && entries.some((entry) => entry.documentId === activeId)) {
      const fresh = await store.getDocument(activeId);
      if (fresh) applyRecord(fresh);
    } else if (entries[0]) {
      // Show the text that was recovered instead of leaving it behind a tab.
      await openDocumentById(entries[0].documentId);
    }
    setNotice(t('recovery.restored'));
  }, [applyRecord, openDocumentById, recovery, store, t]);

  const openTabMenu = useCallback((tabId: string, x: number, y: number) => {
    const tab = tabsRef.current.find((candidate) => candidate.id === tabId);
    if (!tab) return;
    const ctx = { tabId, documentId: tab.documentId, groupId: tab.groupId, pinned: tab.pinned, dirty: tab.dirty };
    setMenu({ x, y, items: registry.menu('tab', ctx), onSelect: (id) => void registry.run(id, ctx) });
  }, [registry]);

  const openGroupMenu = useCallback((groupId: string, x: number, y: number) => {
    if (!groupsRef.current.some((group) => group.id === groupId)) return;
    const ctx = {
      groupId,
      workspaceId: workspaceRef.current,
      isDefault: false,
      tabCount: tabsRef.current.filter((tab) => tab.groupId === groupId).length,
    };
    setMenu({ x, y, items: registry.menu('tabGroup', ctx), onSelect: (id) => void registry.run(id, ctx) });
  }, [registry]);

  /** Clipboard text into whichever editor has focus, else appended to the end. */
  const pasteFromClipboard = useCallback(async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text) return;
      const active = document.activeElement as HTMLElement | null;
      const inEditor = active?.closest('.noto-rich-content, .cm-content');
      if (inEditor) {
        document.execCommand('insertText', false, text);
        return;
      }
      const next = textRef.current ? `${textRef.current}\n${text}` : text;
      textRef.current = next;
      setText(next);
      setSaveState('unsaved');
      scheduleSave();
    } catch {
      setNotice(t('notice.clipboardRefused'));
    }
  }, [scheduleSave, t]);

  /**
   * Stores the images and puts them where the caret is, in whichever editor is
   * open. The rich view gets a picture node, the code view gets the markdown
   * reference the same document already reads, and the bytes live in the store
   * so the note still has them after a reload.
   */
  const insertImages = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;
      const rich = tabsRef.current.find((tab) => tab.id === activeTabRef.current)?.editorType === 'rich';
      let added = 0;
      for (const file of files) {
        const attached = await attachFileRef.current(file);
        if (!attached) continue;
        added += 1;
        if (rich) {
          richEditorRef.current?.insertImage(attached.id, attached.filename);
        } else {
          const block = `![${attached.filename.replace(/[[\]]/g, '')}](attachment:${attached.id})`;
          // The caret lands on the line after the picture, so it is drawn at
          // once instead of waiting for the cursor to leave the reference.
          codeEditorRef.current?.insertBlock(block, block.length + 1);
        }
      }
      if (added > 0) setNotice(t('notice.imageAdded'));
    },
    [t],
  );

  /** A screenshot on the clipboard becomes an attachment and lands in the document. */
  const pasteImageFromClipboard = useCallback(async () => {
    try {
      const items = await navigator.clipboard.read();
      const files: File[] = [];
      for (const item of items) {
        const type = item.types.find((candidate) => candidate.startsWith('image/'));
        if (!type) continue;
        const blob = await item.getType(type);
        const extension = type.split('/')[1] ?? 'png';
        files.push(new File([blob], `screenshot-${Date.now()}.${extension}`, { type }));
      }
      if (files.length === 0) {
        setNotice(t('notice.noImage'));
        return;
      }
      await insertImages(files);
    } catch {
      setNotice(t('notice.clipboardRefused'));
    }
  }, [insertImages, t]);

  /**
   * One clipboard entry point for the whole window. Ctrl+V of a screenshot
   * fires a paste event wherever the focus is, and Chrome hands the picture
   * over as a file on the event itself, so this needs no clipboard permission.
   */
  useEffect(() => {
    const imagesFrom = (data: DataTransfer | null): File[] => {
      if (!data) return [];
      const files: File[] = [];
      for (const item of Array.from(data.items ?? [])) {
        if (item.kind !== 'file' || !item.type.startsWith('image/')) continue;
        const file = item.getAsFile();
        if (file) files.push(file);
      }
      if (files.length === 0) {
        for (const file of Array.from(data.files ?? [])) {
          if (file.type.startsWith('image/')) files.push(file);
        }
      }
      return files;
    };

    const onPaste = (event: ClipboardEvent) => {
      const files = imagesFrom(event.clipboardData);
      if (files.length === 0) return;
      event.preventDefault();
      event.stopPropagation();
      void insertImages(files);
    };

    const onDrop = (event: DragEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest('.noto-editor-surface')) return;
      const files = Array.from(event.dataTransfer?.files ?? []).filter((file) => file.type.startsWith('image/'));
      if (files.length === 0) return;
      event.preventDefault();
      event.stopPropagation();
      void insertImages(files);
    };

    const onDragOver = (event: DragEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest('.noto-editor-surface')) return;
      if (!Array.from(event.dataTransfer?.types ?? []).includes('Files')) return;
      event.preventDefault();
    };

    window.addEventListener('paste', onPaste, true);
    window.addEventListener('drop', onDrop, true);
    window.addEventListener('dragover', onDragOver, true);
    return () => {
      window.removeEventListener('paste', onPaste, true);
      window.removeEventListener('drop', onDrop, true);
      window.removeEventListener('dragover', onDragOver, true);
    };
  }, [insertImages]);

  const openEditorMenu = useCallback((x: number, y: number) => {
    const selection = window.getSelection();
    const tab = tabsRef.current.find((candidate) => candidate.id === activeTabRef.current);
    const editorType = tab?.editorType === 'rich' ? ('rich' as const) : ('plain' as const);
    const inTable =
      editorType === 'rich'
        ? Boolean(richEditorRef.current?.isInTable())
        : findTableAt(textRef.current, cursorRef.current?.head ?? textRef.current.length) !== null;
    const ctx = {
      documentId: docRef.current?.id ?? '',
      editorType,
      canUndo: true,
      canRedo: true,
      hasSelection: Boolean(selection && selection.toString().length > 0),
      inTable,
    };
    setMenu({ x, y, items: registry.menu('editor', ctx), onSelect: (id) => void registry.run(id, ctx) });
  }, [registry]);

  /** Write a settled body back into the open document. */
  const applyResolvedBody = useCallback(
    (body: string) => {
      const active = tabsRef.current.find((tab) => tab.id === activeTabRef.current);
      textRef.current = body;
      setText(body);
      richRef.current = active?.editorType === 'rich' ? markdownToRich(body) : null;
      setEditorKey((current) => current + 1);
      setSaveState('unsaved');
      scheduleSave();
    },
    [scheduleSave],
  );

  const connectSync = useCallback(
    (url: string, key: string) => {
      try {
        const config = readSyncConfig({ url, anonKey: key });
        if (!config.enabled) {
          setSyncNotice(t('sync.refusedGeneric'));
          return;
        }
        const settings: SyncSettings = { url: config.url, anonKey: config.anonKey };
        saveSyncSettings(settings);
        setSyncSettings(settings);
        setSyncNotice(t('sync.saved'));
      } catch (error) {
        setSyncNotice(connectErrorMessage(t, error));
      }
    },
    [t],
  );

  const disconnectSync = useCallback(() => {
    saveSyncSettings(null);
    setSyncSettings(null);
    setSyncSession(null);
    setSyncNotice(t('sync.disconnected'));
  }, [t]);

  const authClient = useMemo(
    () => (syncSettings ? new SupabaseAuth({ url: syncSettings.url, anonKey: syncSettings.anonKey }) : null),
    [syncSettings],
  );

  const signIn = useCallback(
    async (email: string, password: string) => {
      if (!authClient) return;
      setAuthBusy(true);
      setAuthNotice(null);
      try {
        const session = await authClient.signIn(email.trim(), password);
        setSyncSession(session);
        saveSyncSession(session);
        setAuthNotice(null);
      } catch (error) {
        setAuthNotice(t('sync.authFailed', { message: error instanceof Error ? error.message : String(error) }));
      } finally {
        setAuthBusy(false);
      }
    },
    [authClient, t],
  );

  const signUp = useCallback(
    async (email: string, password: string) => {
      if (!authClient) return;
      setAuthBusy(true);
      setAuthNotice(null);
      try {
        const result = await authClient.signUp(email.trim(), password);
        if (result.session) {
          setSyncSession(result.session);
          saveSyncSession(result.session);
        } else {
          setAuthNotice(t('sync.confirmEmail'));
        }
      } catch (error) {
        setAuthNotice(t('sync.authFailed', { message: error instanceof Error ? error.message : String(error) }));
      } finally {
        setAuthBusy(false);
      }
    },
    [authClient, t],
  );

  const signOut = useCallback(async () => {
    if (authClient && syncSession) await authClient.signOut(syncSession);
    saveSyncSession(null);
    setSyncSession(null);
    setAuthNotice(null);
  }, [authClient, syncSession]);

  /**
   * Bring down what other devices wrote for the open document, and turn anything
   * that clashes into the three-choice conflict the panel shows.
   */
  const refreshFromServer = useCallback(
    async (transport: SupabaseTransport) => {
      const document = docRef.current;
      if (!document) return;
      const pulled = await transport.pull(null);
      const changes = toRemoteChanges(pulled.operations);
      if (changes.length === 0) {
        setPushNotice(t('sync.pullNothing'));
        return;
      }

      // Documents this device has never seen are created from the server, which is
      // what makes a fresh profile restore a library rather than only update it.
      let restored = 0;
      for (const change of changes) {
        if (typeof change.body !== 'string') continue;
        if (await store.getDocument(change.documentId)) continue;
        const workspaceId = workspaceRef.current;
        if (!workspaceId) continue;
        await store.adoptDocument({
          id: change.documentId,
          workspaceId,
          title: change.title ?? '',
          text: change.body,
        });
        restored += 1;
      }
      if (restored > 0) {
        const workspaceId = workspaceRef.current;
        if (workspaceId) void refreshLibrary(workspaceId);
        setPushNotice(t('sync.restored', { count: String(restored) }));
      }

      const mine = changes.filter((change) => change.documentId === document.id);
      if (mine.length === 0) {
        if (restored === 0) setPushNotice(t('sync.pullNothing'));
        return;
      }
      // An autosaved tab looks clean but its text may still be unpublished, so the
      // outbox decides, not the tab's dirty flag.
      const outbox = [...(await store.listSyncOperations('pending')), ...(await store.listSyncOperations('failed'))];
      const dirty = hasUnsyncedChanges(outbox, document.id);
      const result = mergeRemote(
        [{ documentId: document.id, title: document.title, body: textRef.current, revision: revRef.current ?? 1, dirty }],
        mine,
      );
      if (result.conflicts.length > 0) {
        setSyncConflicts(result.conflicts);
        setPushNotice(t('sync.foundConflict'));
        return;
      }
      if (result.applied.length > 0) {
        applyResolvedBody(result.applied[0].body);
        setPushNotice(t('sync.pulled'));
      } else {
        setPushNotice(t('sync.pullNothing'));
      }
    },
    [applyResolvedBody, refreshLibrary, store, t],
  );

  const openTransport = useCallback(async () => {
    if (!syncSettings || !syncSession) return null;
    let session = syncSession;
    if (needsRefresh(session) && authClient) {
      try {
        session = await authClient.refresh(session);
        setSyncSession(session);
        saveSyncSession(session);
      } catch {
        // A refused refresh means the session is gone: go local-only and say so.
        setSyncSession(null);
        saveSyncSession(null);
        setAuthNotice(t('sync.sessionExpired'));
        return null;
      }
    }
    const transport = new SupabaseTransport(
      { url: syncSettings.url, anonKey: syncSettings.anonKey },
      session,
    );
    const device = await store.ensureSyncDevice({ name: 'Web', platform: 'web' });
    await transport.ensureDevice(device.id, device.name, device.platform);
    return transport;
  }, [authClient, store, syncSession, syncSettings, t]);

  /**
   * Push what the outbox holds, with the real transport. Everything here is the
   * production path: the engine drains the queue, the transport does the
   * compare-and-set, and the store records the outcome.
   */
  const pushNow = useCallback(async () => {
    setAuthBusy(true);
    setPushNotice(null);
    try {
      const transport = await openTransport();
      if (!transport) return;
      const engine = new SyncEngine(transport, store);
      const outcome = await engine.drain();
      setSyncPending(await store.countPendingSyncOperations());
      setPushNotice(
        outcome.conflicts.length > 0
          ? t('sync.pushConflicts', { accepted: String(outcome.accepted), count: String(outcome.conflicts.length) })
          : t('sync.pushed', { accepted: String(outcome.accepted), pending: String(outcome.pendingAfter) }),
      );
      if (outcome.conflicts.length > 0) await refreshFromServer(transport);
    } catch (error) {
      setPushNotice(t('sync.authFailed', { message: error instanceof Error ? error.message : String(error) }));
    } finally {
      setAuthBusy(false);
    }
  }, [openTransport, refreshFromServer, store, t]);

  const pullNow = useCallback(async () => {
    setAuthBusy(true);
    setPushNotice(null);
    try {
      const transport = await openTransport();
      if (!transport) return;
      await refreshFromServer(transport);
    } catch (error) {
      setPushNotice(t('sync.authFailed', { message: error instanceof Error ? error.message : String(error) }));
    } finally {
      setAuthBusy(false);
    }
  }, [openTransport, refreshFromServer, t]);

  /**
   * Stand-in for a second device while no backend is configured: it pushes the
   * text this device holds plus one line, through the real merge, so the conflict
   * path and its three choices are exercised by the same code that will run
   * against the server.
   */
  const simulateSecondDevice = useCallback(() => {
    const document = docRef.current;
    if (!document) {
      setSyncNotice(t('sync.needDocument'));
      return;
    }
    const localBody = textRef.current;
    const revision = revRef.current ?? 1;
    const result = mergeRemote(
      [{ documentId: document.id, title: document.title, body: localBody, revision, dirty: true }],
      [
        {
          documentId: document.id,
          body: `${localBody}\n\nEdited on the other device.`,
          serverRev: revision + 1,
          deviceId: 'demo-device',
          updatedAt: new Date().toISOString(),
        },
      ],
    );
    setSyncConflicts(result.conflicts);
    setSyncNotice(result.conflicts.length > 0 ? t('sync.foundConflict') : t('sync.noConflicts'));
  }, [t]);

  const settleConflict = useCallback(
    (id: string, choice: 'mine' | 'theirs' | 'both') => {
      const conflict = syncConflicts.find((candidate) => candidate.documentId === id);
      if (!conflict) return;
      const resolution = resolveConflict(conflict, choice);
      applyResolvedBody(resolution.body);
      setSyncConflicts((current) => current.filter((candidate) => candidate.documentId !== id));
      setSyncNotice(
        t(choice === 'mine' ? 'sync.keptMine' : choice === 'theirs' ? 'sync.keptTheirs' : 'sync.keptBoth'),
      );
    },
    [applyResolvedBody, syncConflicts, t],
  );

  /**
   * Upload this document's files to the bucket. The caps are the same ones the
   * panel enforces, so a refused file never leaves the device.
   */
  const uploadAttachmentsToServer = useCallback(async () => {
    const document = docRef.current;
    if (!document || !syncSettings || !syncSession) {
      setSyncUploadStatus(t('sync.needDocument'));
      return;
    }
    setAuthBusy(true);
    setSyncUploadStatus(null);
    try {
      let session = syncSession;
      if (needsRefresh(session) && authClient) {
        session = await authClient.refresh(session);
        setSyncSession(session);
        saveSyncSession(session);
      }
      const candidates = attachments.map((attachment) => ({
        id: attachment.id,
        documentId: document.id,
        filename: attachment.filename,
        byteSize: attachment.byteSize,
      }));
      const plan = planAttachmentUploads(candidates, 0, {
        perFileBytes: MAX_ATTACHMENT_BYTES,
        perDocumentBytes: MAX_TOTAL_ATTACHMENT_BYTES,
      });
      if (plan.refused.length > 0) {
        setSyncUploadStatus(t('sync.uploadRefused', { count: String(plan.refused.length) }));
      }
      const report = await runAttachmentUploads(
        plan,
        {
          upload: async (candidate) => {
            const bytes = await store.getAttachmentBytes(candidate.id);
            if (!bytes) throw new Error('bytes missing locally');
            await uploadAttachment(
              { url: syncSettings.url, anonKey: syncSettings.anonKey },
              session,
              {
                attachmentId: candidate.id,
                documentId: candidate.documentId,
                filename: candidate.filename,
                mimeType: mimeOf(candidate.filename),
                bytes,
                sha256: sha256Hex(bytes),
              },
            );
          },
        },
        (progress) =>
          setSyncUploadStatus(
            t('sync.uploading', {
              done: String(progress.completed),
              total: String(progress.total),
              name: progress.filename,
            }),
          ),
      );
      setSyncUploaded((current) => [...new Set([...current, ...report.uploaded])]);
      setSyncUploadStatus(
        report.failed.length > 0
          ? t('sync.uploadFailed', { count: String(report.failed.length) })
          : t('sync.uploadDone', { count: String(report.uploaded.length) }),
      );
    } catch (error) {
      setSyncUploadStatus(t('sync.authFailed', { message: error instanceof Error ? error.message : String(error) }));
    } finally {
      setAuthBusy(false);
    }
  }, [attachments, authClient, store, syncSession, syncSettings, t]);

  /**
   * Runs the real upload planner and uploader against a stand-in port, so the caps
   * and the progress reporting are exercised before a backend exists.
   */
  const simulateUploads = useCallback(async () => {
    const document = docRef.current;
    if (!document) {
      setSyncUploadStatus(t('sync.needDocument'));
      return;
    }
    const candidates = attachments.map((attachment) => ({
      id: attachment.id,
      documentId: document.id,
      filename: attachment.filename,
      byteSize: attachment.byteSize,
    }));
    const plan = planAttachmentUploads(candidates, 0, {
      perFileBytes: MAX_ATTACHMENT_BYTES,
      perDocumentBytes: MAX_TOTAL_ATTACHMENT_BYTES,
    });
    if (plan.refused.length > 0) {
      setSyncUploadStatus(t('sync.uploadRefused', { count: String(plan.refused.length) }));
    }
    if (plan.ready.length > 0) {
      // Show the first file before the uploader starts, so a slow file never looks
      // like nothing happened.
      setSyncUploadStatus(
        t('sync.uploading', { done: '0', total: String(plan.ready.length), name: plan.ready[0].filename }),
      );
    }
    const report = await runAttachmentUploads(
      plan,
      { upload: async () => new Promise((resolve) => setTimeout(resolve, 220)) },
      (progress) => setSyncUploadStatus(t('sync.uploading', { done: String(progress.completed), total: String(progress.total), name: progress.filename })),
    );
    setSyncUploaded((current) => [...new Set([...current, ...report.uploaded])]);
    setSyncUploadStatus(
      report.failed.length > 0
        ? t('sync.uploadFailed', { count: String(report.failed.length) })
        : t('sync.uploadDone', { count: String(report.uploaded.length) }),
    );
  }, [attachments, t]);

  // The folder and its permission come back from the store on every load; the
  // permission itself never survives a restart, which is what the banner is for.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const handle = (await store.getPreference<FileSystemDirectoryHandle>(BACKUP_FOLDER_KEY).catch(() => null)) ?? null;
      const lastAt = (await store.getPreference<number>(BACKUP_LAST_KEY).catch(() => null)) ?? null;
      const state = await backupPermission(handle);
      if (cancelled) return;
      setBackupHandle(handle);
      setBackupLastAt(typeof lastAt === 'number' ? lastAt : null);
      setBackupState(handle ? state : supportsBackup() ? 'prompt' : 'unsupported');
    })();
    return () => {
      cancelled = true;
    };
  }, [store]);

  /** Once a week, when the folder is still allowed, a copy is written without asking. */
  useEffect(() => {
    if (!backupHandle || backupState !== 'granted' || backupBusyRef.current) return;
    if (!backupDue(backupLastAt)) return;
    void runBackup(backupHandle);
  }, [backupHandle, backupState, backupLastAt, runBackup]);

  useEffect(() => {
    void store
      .getPreference<string[]>(SAVED_SEARCHES_KEY)
      .then((stored) => {
        if (Array.isArray(stored)) setSavedSearches(stored.filter((item) => typeof item === 'string'));
      })
      .catch(() => undefined);
  }, [store]);

  useEffect(() => {
    void store
      .getPreference<ProjectMap>(PROJECTS_KEY)
      .then((stored) => {
        if (stored && typeof stored === 'object') setProjects(stored);
      })
      .catch(() => undefined);
  }, [store]);

  const checkStorage = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return;
    const estimate = await navigator.storage.estimate().catch(() => null);
    if (!estimate?.quota) return;
    const ratio = (estimate.usage ?? 0) / estimate.quota;
    setStorageWarn(ratio >= 0.8 ? ratio : null);
  }, []);

  useEffect(() => {
    void checkStorage();
  }, [attachments, checkStorage]);

  const outline = useMemo(() => (outlineOpen ? parseOutline(text) : []), [outlineOpen, text]);

  /** Jumps to a heading: the code view by offset, the rich view by its element. */
  const pickHeading = useCallback((heading: OutlineHeading) => {
    const tab = tabsRef.current.find((candidate) => candidate.id === activeTabRef.current);
    if (!tab) return;
    if (tab.editorType === 'rich') {
      const nodes = document.querySelectorAll(
        '.noto-rich-content h1, .noto-rich-content h2, .noto-rich-content h3, .noto-rich-content h4, .noto-rich-content h5, .noto-rich-content h6',
      );
      const node = nodes[heading.index];
      if (node instanceof HTMLElement) node.scrollIntoView({ block: 'start', behavior: 'smooth' });
      return;
    }
    codeEditorRef.current?.reveal(heading.offset, heading.offset + heading.text.length);
  }, []);

  /** Keeps a search for later, once, and forgets one when it is removed. */
  const saveSearch = useCallback(() => {
    const query = searchQuery.trim();
    if (query.length === 0) return;
    setSavedSearches((current) => {
      if (current.includes(query)) return current;
      const next = [...current, query].slice(-20);
      void store.setPreference(SAVED_SEARCHES_KEY, next).catch(() => undefined);
      return next;
    });
  }, [searchQuery, store]);

  const forgetSearch = useCallback((query: string) => {
    setSavedSearches((current) => {
      const next = current.filter((item) => item !== query);
      void store.setPreference(SAVED_SEARCHES_KEY, next).catch(() => undefined);
      return next;
    });
  }, [store]);

  /** Keeps the note's text as a version, unless it is the one already kept. */
  const takeSnapshot = useCallback(async () => {
    const documentId = activeDocumentIdRef.current;
    if (!documentId) return;
    const text = textRef.current;
    const stored = (await store.getPreference<Snapshot[]>(snapshotKey(documentId)).catch(() => null)) ?? [];
    const next = pushSnapshot(stored, { at: Date.now(), text });
    if (next.length === stored.length && next[0]?.at === stored[0]?.at) return;
    await store.setPreference(snapshotKey(documentId), next).catch(() => undefined);
    if (documentId === activeDocumentIdRef.current) setHistoryList(next);
  }, [store]);
  takeSnapshotRef.current = takeSnapshot;

  // A note that stays open keeps a version every ten minutes, and the note that
  // is left keeps one on the way out, so nothing depends on the tab surviving.
  useEffect(() => {
    const openId = activeDocumentIdRef.current;
    if (!openId) return;
    void store
      .getPreference<Snapshot[]>(snapshotKey(openId))
      .then((stored) => setHistoryList(Array.isArray(stored) ? stored : []))
      .catch(() => setHistoryList([]));
    void takeSnapshot();
    const timer = window.setInterval(() => void takeSnapshot(), SNAPSHOT_EVERY_MS);
    return () => {
      window.clearInterval(timer);
      void takeSnapshot();
    };
  }, [activeTabId, store, takeSnapshot]);

  const openHistory = useCallback(async () => {
    const documentId = activeDocumentIdRef.current;
    if (!documentId) return;
    const stored = (await store.getPreference<Snapshot[]>(snapshotKey(documentId)).catch(() => null)) ?? [];
    setHistoryList(Array.isArray(stored) ? stored : []);
    setHistoryOpen(true);
  }, [store]);
  openHistoryRef.current = openHistory;

  /** A restore is an ordinary edit: the text goes in, and the note saves it. */
  const restoreSnapshot = useCallback(
    (snapshot: Snapshot) => {
      setHistoryOpen(false);
      setText(snapshot.text);
      textRef.current = snapshot.text;
      setEditorKey((current) => current + 1);
      setSaveState('unsaved');
      scheduleSave();
      setNotice(t('history.restored', { when: new Date(snapshot.at).toLocaleString(locale === 'ar' ? 'ar-EG' : 'en-GB', { hour: '2-digit', minute: '2-digit' }) }));
    },
    [locale, t],
  );

  const openPalette = useCallback(() => {
    setPaletteQuery('');
    setPaletteOpen(true);
  }, []);
  openPaletteRef.current = openPalette;

  /** Everything the palette can do, notes first: what is here, then what it does. */
  const paletteItems = useMemo<PaletteItem[]>(() => {
    const folded = foldForSearch(paletteQuery.trim()).text;
    const keep = (label: string) => (folded.length === 0 ? true : foldForSearch(label).text.includes(folded));
    const items: PaletteItem[] = [];
    for (const doc of workspaceDocs) {
      // The open note's title is what is on screen now, not what the list read.
      const live = doc.id === docRef.current?.id ? titleRef.current : doc.title;
      const label = live || t('doc.untitled');
      if (!keep(label)) continue;
      items.push({
        id: `note:${doc.id}`,
        label,
        hint: t('palette.noteHint'),
        group: t('palette.notes'),
        run: () => {
          void openDocumentByIdRef.current?.(doc.id);
        },
      });
    }
    const commands: { id: string; label: string; hint: string; run: () => void }[] = [
      { id: 'cmd:new', label: t('action.newDocument'), hint: t('palette.commandHint'), run: () => void addDocument({}) },
      { id: 'cmd:save', label: t('action.saveNow'), hint: t('palette.commandHint'), run: () => saveNow() },
      { id: 'cmd:search', label: t('search.title'), hint: 'Ctrl+Shift+F', run: () => void openSearch() },
      { id: 'cmd:outline', label: t('outline.title'), hint: t('palette.commandHint'), run: () => setOutlineOpen(true) },
      { id: 'cmd:export', label: t('action.exportAll'), hint: t('palette.commandHint'), run: () => void exportArchive() },
      { id: 'cmd:backup', label: t('backup.choose'), hint: t('palette.commandHint'), run: () => void chooseBackupFolder() },
      { id: 'cmd:backup-now', label: t('backup.now'), hint: t('palette.commandHint'), run: () => void runBackup(backupHandle) },
      { id: 'cmd:today-note', label: t('action.todayNote'), hint: t('palette.commandHint'), run: () => void openTodayNoteRef.current() },
      { id: 'cmd:timeline', label: t('timeline.title'), hint: t('palette.commandHint'), run: () => void openTimelineRef.current() },
      { id: 'cmd:history', label: t('action.history'), hint: t('palette.commandHint'), run: () => void openHistoryRef.current() },
      { id: 'cmd:word', label: t('action.exportWord'), hint: t('palette.commandHint'), run: () => exportWordRef.current() },
      { id: 'cmd:pdf', label: t('action.exportPdf'), hint: t('palette.commandHint'), run: () => printNoteRef.current() },
      { id: 'cmd:kanban', label: t('kanban.title'), hint: t('palette.commandHint'), run: () => openKanbanRef.current() },
      { id: 'cmd:clean', label: t('action.cleanMarkdown'), hint: t('palette.commandHint'), run: () => cleanNoteRef.current() },
      { id: 'cmd:project', label: t('action.setProject'), hint: t('palette.commandHint'), run: () => setProjectDialog({ value: projectOf(projects, docRef.current?.id ?? '') }) },
      { id: 'cmd:today', label: t('action.todayTemplate'), hint: t('palette.commandHint'), run: () => void startTodayRef.current() },
      { id: 'cmd:report', label: t('action.achievementReport'), hint: t('palette.commandHint'), run: () => void buildReportRef.current() },
      { id: 'cmd:prompts', label: t('prompts.title'), hint: t('palette.commandHint'), run: () => void openPromptsRef.current() },
      { id: 'cmd:snippets', label: t('snippets.title'), hint: t('palette.commandHint'), run: () => void openSnippetsRef.current() },
      { id: 'cmd:paste-image', label: t('screenshot.paste'), hint: 'Ctrl+Shift+V', run: () => void pasteScreenshotRef.current() },
      { id: 'cmd:files', label: t('action.attachments'), hint: t('palette.commandHint'), run: () => setAttachmentsOpen(true) },
      { id: 'cmd:library', label: t('action.library'), hint: t('palette.commandHint'), run: () => setLibraryOpen(true) },
      {
        id: 'cmd:theme',
        label: `${t('action.theme')}: ${theme === 'dark' ? t('theme.light') : t('theme.dark')}`,
        hint: t('palette.commandHint'),
        run: () => setTheme(theme === 'dark' ? 'light' : 'dark'),
      },
      {
        id: 'cmd:locale',
        label: `${t('action.language')}: ${locale === 'ar' ? 'English' : 'العربية'}`,
        hint: t('palette.commandHint'),
        run: () => setLocale(locale === 'ar' ? 'en' : 'ar'),
      },
      { id: 'cmd:shortcuts', label: t('action.shortcuts'), hint: '?', run: () => setShortcutsOpen(true) },
    ];
    for (const command of commands) {
      if (!keep(command.label)) continue;
      items.push({ ...command, group: t('palette.commands') });
    }
    return items.slice(0, 60);
  }, [
    addDocument,
    backupHandle,
    chooseBackupFolder,
    exportArchive,
    locale,
    openSearch,
    paletteQuery,
    projects,
    runBackup,
    saveNow,
    t,
    theme,
    title,
    workspaceDocs,
  ]);

  /** Reads every note's code blocks, with the open note as it stands now. */
  const openSnippets = useCallback(async () => {
    setSnippetsOpen(true);
    const workspaceId = workspaceRef.current;
    if (!workspaceId) return;
    const docs = await store.listDocuments(workspaceId);
    const found: Snippet[] = [];
    for (const doc of docs) {
      const record = await store.getDocument(doc.id).catch(() => null);
      if (!record) continue;
      const live = doc.id === docRef.current?.id ? textRef.current : record.body?.text ?? '';
      for (const snippet of parseSnippets(live)) {
        found.push({ ...snippet, noteId: doc.id, noteTitle: record.title });
      }
    }
    setSnippetList(found);
  }, [store]);

  openSnippetsRef.current = openSnippets;

  const shownSnippets = useMemo(
    () => filterSnippets(snippetList, snippetQuery).slice(0, 200),
    [snippetList, snippetQuery],
  );

  const copySnippet = useCallback((snippet: Snippet) => {
    void navigator.clipboard.writeText(snippet.code).then(
      () => setNotice(t('snippets.copied')),
      () => setNotice(t('snippets.copyFailed')),
    );
  }, [t]);

  /** The folder the prompts live in, made the first time it is needed. */
  const promptsFolder = useCallback(async (): Promise<Folder | null> => {
    const workspaceId = workspaceRef.current;
    if (!workspaceId) return null;
    const name = t('prompts.folder');
    const folders = await store.listFolders(workspaceId).catch(() => [] as Folder[]);
    const found = folders.find((folder) => folder.name === name);
    if (found) return found;
    return store.createFolder({ workspaceId, name, parentId: null }).catch(() => null);
  }, [store, t]);

  /** Every note in the prompts folder, read when the panel opens. */
  const openPrompts = useCallback(async () => {
    setPromptsOpen(true);
    const workspaceId = workspaceRef.current;
    if (!workspaceId) return;
    const folder = await promptsFolder();
    if (!folder) return;
    const docs = await store.listDocuments(workspaceId);
    const prompts: PromptNote[] = [];
    for (const doc of docs) {
      if (doc.folderId !== folder.id) continue;
      const record = await store.getDocument(doc.id).catch(() => null);
      if (!record) continue;
      const live = doc.id === docRef.current?.id ? textRef.current : record.body?.text ?? '';
      prompts.push({ noteId: doc.id, title: record.title, text: live });
    }
    setPromptList(prompts);
  }, [promptsFolder, store]);
  openPromptsRef.current = openPrompts;

  /** A new prompt starts as a note with a variable in it, so the idea is visible. */
  const newPrompt = useCallback(async () => {
    const folder = await promptsFolder();
    if (!folder) return;
    setPromptsOpen(false);
    await addDocument({ title: t('prompts.newTitle'), folderId: folder.id, text: t('prompts.template') });
  }, [addDocument, promptsFolder, t]);

  const shownPrompts = useMemo(
    () => filterPrompts(promptList, promptQuery).slice(0, 100),
    [promptList, promptQuery],
  );

  const copyPrompt = useCallback((text: string) => {
    void navigator.clipboard.writeText(text).then(
      () => setNotice(t('prompts.copied')),
      () => setNotice(t('snippets.copyFailed')),
    );
  }, [t]);

  const kanbanCardList = useMemo(() => (kanbanOpen ? kanbanCards(text) : []), [kanbanOpen, text]);

  /** Moves one card and writes the note back, so the list and the board agree. */
  const moveCard = useCallback(
    (card: KanbanCard, state: TaskState) => {
      const next = setCardState(textRef.current, card, state);
      const caret = cursorRef.current?.head ?? next.length;
      codeEditorRef.current?.applyText(next, Math.min(caret, next.length));
    },
    [],
  );

  const openKanban = useCallback(() => {
    const tab = tabsRef.current.find((candidate) => candidate.id === activeTabRef.current);
    if (tab?.editorType === 'rich') {
      setNotice(t('kanban.codeOnly'));
      return;
    }
    setKanbanOpen(true);
  }, [t]);
  openKanbanRef.current = openKanban;

  /** Rewrites the note's markdown into what a person would have typed. */
  const cleanNote = useCallback(() => {
    const tab = tabsRef.current.find((candidate) => candidate.id === activeTabRef.current);
    if (!tab) return;
    if (tab.editorType === 'rich') {
      setNotice(t('cleanup.codeOnly'));
      return;
    }
    const result = cleanMarkdown(textRef.current);
    if (result.changes.length === 0) {
      setNotice(t('cleanup.nothing'));
      return;
    }
    const caret = cursorRef.current?.head ?? result.text.length;
    codeEditorRef.current?.applyText(result.text, Math.min(caret, result.text.length));
    setNotice(t('cleanup.done', { count: result.changes.length }));
  }, [t]);

  /** Puts a project on the note that is open, and remembers it for the report. */
  const saveProject = useCallback(
    async (value: string) => {
      const documentId = activeDocumentIdRef.current;
      if (!documentId) return;
      const name = value.trim();
      const next: ProjectMap = { ...projects };
      if (name.length === 0) delete next[documentId];
      else next[documentId] = name;
      setProjects(next);
      await store.setPreference(PROJECTS_KEY, next).catch(() => undefined);
      setNotice(name.length === 0 ? t('project.cleared') : t('project.saved', { name }));
    },
    [projects, store, t],
  );

  const dateLabel = useMemo(() => {
    const now = new Date();
    return now.toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }, [locale]);

  /** A day's list, with a line waiting under every project the user already uses. */
  const startToday = useCallback(async () => {
    await addDocument({
      title: `${t('today.title')} — ${dateLabel}`,
      text: todayTemplate(projectNames(projects)),
    });
  }, [addDocument, dateLabel, projects, t]);

  /** Reads the ticked boxes of every note and writes the report as its own note. */
  const buildReport = useCallback(async () => {
    const workspaceId = workspaceRef.current;
    if (!workspaceId) return;
    const docs = await store.listDocuments(workspaceId);
    const notes: { id: string; title: string; text: string }[] = [];
    for (const doc of docs) {
      const record = await store.getDocument(doc.id).catch(() => null);
      if (!record) continue;
      const live = doc.id === docRef.current?.id ? textRef.current : record.body?.text ?? '';
      notes.push({ id: doc.id, title: record.title, text: live });
    }
    const report = buildAchievementReport(notes, projects, {
      dateLabel: `${t('report.title')} — ${dateLabel}`,
      untagged: t('report.untagged'),
    });
    await addDocument({ title: `${t('report.title')} — ${dateLabel}`, text: report.markdown });
    setNotice(t('report.created', { count: report.total }));
  }, [addDocument, dateLabel, projects, store, t]);

  /** The folder the days live in, made the first time it is needed. */
  const daysFolder = useCallback(async (): Promise<Folder | null> => {
    const workspaceId = workspaceRef.current;
    if (!workspaceId) return null;
    const name = t('timeline.folder');
    const folders = await store.listFolders(workspaceId).catch(() => [] as Folder[]);
    const found = folders.find((folder) => folder.name === name);
    if (found) return found;
    return store.createFolder({ workspaceId, name, parentId: null }).catch(() => null);
  }, [store, t]);

  /** Reads the days folder: one note per day, newest first. */
  const readDays = useCallback(async (): Promise<DailyNote[]> => {
    const workspaceId = workspaceRef.current;
    const folder = await daysFolder();
    if (!workspaceId || !folder) return [];
    const docs = await store.listDocuments(workspaceId);
    const days: DailyNote[] = [];
    for (const doc of docs) {
      if (doc.folderId !== folder.id) continue;
      const record = await store.getDocument(doc.id).catch(() => null);
      if (!record) continue;
      const live = doc.id === docRef.current?.id ? textRef.current : record.body?.text ?? '';
      days.push({ id: doc.id, title: record.title, text: live, date: dailyDate(live), createdAt: doc.createdAt });
    }
    return sortDaily(days);
  }, [daysFolder, store]);

  const todayIso = useMemo(() => {
    const now = new Date();
    const pad = (value: number) => String(value).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  }, []);

  /** Today's note: the one that already exists, or a new day started properly. */
  const openTodayNote = useCallback(async () => {
    const folder = await daysFolder();
    if (!folder) return;
    const days = await readDays();
    const existing = days.find((day) => isDay(day, todayIso));
    if (existing) {
      setTimelineOpen(false);
      await openDocumentByIdRef.current?.(existing.id);
      return;
    }
    const previous = days[0] ?? null;
    const title = `${t('today.title')} — ${dateLabel}`;
    setTimelineOpen(false);
    await addDocument({
      title,
      folderId: folder.id,
      text: dailyStarter(todayIso, previous ? { title: previous.title, date: previous.date ?? todayIso } : null),
    });
  }, [addDocument, dateLabel, daysFolder, readDays, t, todayIso]);
  openTodayNoteRef.current = openTodayNote;

  const openTimeline = useCallback(async () => {
    setTimelineOpen(true);
    setDailyList(await readDays());
  }, [readDays]);
  openTimelineRef.current = openTimeline;

  startTodayRef.current = startToday;
  exportWordRef.current = exportWord;
  printNoteRef.current = printNote;
  cleanNoteRef.current = cleanNote;
  buildReportRef.current = buildReport;

  const pickPaletteItem = useCallback((item: PaletteItem) => {
    setPaletteOpen(false);
    item.run();
  }, []);

  const menus: MenuGroup[] = useMemo(
    () => [
      {
        id: 'file',
        label: t('menu.file'),
        items: [
          { id: 'new', label: t('action.newDocument'), onSelect: () => void addDocument({}) },
          {
            id: 'reopen',
            label: t('action.reopenClosed'),
            disabled: !canReopen,
            onSelect: () => void reopenClosed(),
          },
          { id: 'save', label: t('action.saveNow'), onSelect: saveNow },
          {
            id: 'export-archive',
            label: archiveBusy ? t('archive.working') : t('action.exportAll'),
            disabled: archiveBusy,
            onSelect: () => void exportArchive(),
          },
          {
            id: 'import-archive',
            label: t('action.importArchive'),
            disabled: archiveBusy,
            onSelect: () => importInputRef.current?.click(),
          },
          {
            id: 'backup-folder',
            label: t('backup.choose'),
            disabled: !supportsBackup(),
            onSelect: () => void chooseBackupFolder(),
          },
          {
            id: 'backup-now',
            label: backupBusy ? t('backup.working') : t('backup.now'),
            disabled: !backupHandle || backupBusy,
            onSelect: () => void runBackup(backupHandle),
          },
          { id: 'sync', label: t('sync.title'), onSelect: () => setSyncOpen(true) },
        ],
      },
      {
        id: 'view',
        label: t('menu.view'),
        items: [
          {
            id: 'theme-light',
            label: `${t('action.theme')}: ${t('theme.light')}`,
            checked: theme === 'light',
            onSelect: () => setTheme('light'),
          },
          {
            id: 'theme-dark',
            label: `${t('action.theme')}: ${t('theme.dark')}`,
            checked: theme === 'dark',
            onSelect: () => setTheme('dark'),
          },
          {
            id: 'theme-system',
            label: `${t('action.theme')}: ${t('theme.system')}`,
            checked: theme === 'system',
            onSelect: () => setTheme('system'),
          },
          {
            id: 'editorType',
            label: t('action.changeEditorType'),
            disabled: !activeTab,
            onSelect: () => activeTab && void switchEditorType(activeTab.id),
          },
          {
            id: 'library',
            label: t('action.library'),
            onSelect: () => {
              const workspaceId = workspaceRef.current;
              if (workspaceId) void refreshLibrary(workspaceId);
              setLibraryOpen(true);
            },
          },
          {
            id: 'attachments',
            label: t('action.attachments'),
            disabled: !activeTab,
            onSelect: () => setAttachmentsOpen(true),
          },
          {
            id: 'today-note',
            label: t('action.todayNote'),
            onSelect: () => void openTodayNote(),
          },
          {
            id: 'timeline',
            label: t('timeline.title'),
            onSelect: () => void openTimeline(),
          },
          {
            id: 'kanban',
            label: t('kanban.title'),
            disabled: !activeTab,
            onSelect: () => openKanban(),
          },
          {
            id: 'history',
            label: t('action.history'),
            disabled: !activeTab,
            onSelect: () => void openHistory(),
          },
          {
            id: 'export-word',
            label: t('action.exportWord'),
            disabled: !activeTab,
            onSelect: () => exportWord(),
          },
          {
            id: 'export-pdf',
            label: t('action.exportPdf'),
            disabled: !activeTab,
            onSelect: () => printNote(),
          },
          {
            id: 'clean-markdown',
            label: t('action.cleanMarkdown'),
            disabled: !activeTab,
            onSelect: () => cleanNote(),
          },
          {
            id: 'project-tag',
            label: t('action.setProject'),
            disabled: !activeTab,
            onSelect: () => setProjectDialog({ value: projectOf(projects, activeDocumentId ?? '') }),
          },
          { id: 'today-template', label: t('action.todayTemplate'), onSelect: () => void startToday() },
          { id: 'achievement-report', label: t('action.achievementReport'), onSelect: () => void buildReport() },
          {
            id: 'prompts',
            label: t('prompts.title'),
            onSelect: () => void openPrompts(),
          },
          {
            id: 'snippets',
            label: t('snippets.title'),
            onSelect: () => void openSnippets(),
          },
          {
            id: 'outline',
            label: t('outline.title'),
            disabled: !activeTab,
            onSelect: () => setOutlineOpen(true),
          },
          { id: 'palette', label: t('palette.title'), onSelect: () => openPalette() },
          {
            id: 'appearance',
            label: t('action.appearance'),
            disabled: !activeTab,
            onSelect: () => setAppearanceOpen(true),
          },
          {
            id: 'wrap',
            label: t('action.wordWrap'),
            checked: wordWrap,
            onSelect: () => setWordWrap((current) => !current),
          },
          {
            id: 'locale-en',
            label: `${t('action.language')}: English`,
            checked: locale === 'en',
            onSelect: () => setLocale('en'),
          },
          {
            id: 'locale-ar',
            label: `${t('action.language')}: العربية`,
            checked: locale === 'ar',
            onSelect: () => setLocale('ar'),
          },
          {
            id: 'sidebar',
            label: t('sidebar.title'),
            checked: sidebarOpen,
            onSelect: () => setSidebarOpen((current) => !current),
          },
          { id: 'shortcuts', label: t('action.shortcuts'), onSelect: () => setShortcutsOpen(true) },
          { id: 'zoom-in', label: t('action.zoomIn'), onSelect: () => setTextZoom((z) => clampZoom(z + ZOOM_STEP)) },
          { id: 'zoom-out', label: t('action.zoomOut'), onSelect: () => setTextZoom((z) => clampZoom(z - ZOOM_STEP)) },
          { id: 'zoom-reset', label: t('action.zoomReset'), onSelect: () => setTextZoom(1) },
          {
            id: 'dir-auto',
            label: t('action.directionAuto'),
            checked: dirOverride === 'auto',
            onSelect: () => setDirOverride('auto'),
          },
          {
            id: 'dir-ltr',
            label: t('action.directionLtr'),
            checked: dirOverride === 'ltr',
            onSelect: () => setDirOverride('ltr'),
          },
          {
            id: 'dir-rtl',
            label: t('action.directionRtl'),
            checked: dirOverride === 'rtl',
            onSelect: () => setDirOverride('rtl'),
          },
        ],
      },
      {
        id: 'help',
        label: t('menu.help'),
        items: [
          { id: 'shortcuts', label: t('action.shortcuts'), onSelect: () => setShortcutsOpen(true) },
          {
            id: 'install',
            label: t('pwa.install'),
            disabled: !canInstall,
            onSelect: () => void promptInstall(),
          },
          { id: 'about', label: t('about.title'), onSelect: () => setAboutOpen(true) },
        ],
      },
    ],
    [activeTab, addDocument, canReopen, dirOverride, locale, reopenClosed, saveNow, sidebarOpen, switchEditorType, t, theme, wordWrap],
  );

  const tabViews: TabView[] = tabs.map((tab) => ({
    id: tab.id,
    title: tab.title || t('doc.untitled'),
    dirty: tab.dirty,
    pinned: tab.pinned,
    groupId: tab.groupId,
    position: tab.position,
  }));

  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;
  const lineCount = text.length === 0 ? 1 : text.split('\n').length;

  // ------------------------------------------------------ files and media ---
  const activeDocumentId = activeTab?.documentId ?? null;
  const activeDocumentIdRef = useRef<string | null>(null);
  activeDocumentIdRef.current = activeDocumentId;

  const objectUrlFor = useCallback((bytes: Uint8Array, mimeType: string): string => {
    return URL.createObjectURL(new Blob([bytes as unknown as BlobPart], { type: mimeType }));
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!activeDocumentId) {
      setAttachments([]);
      return;
    }
    void (async () => {
      const list = await store.listAttachments(activeDocumentId).catch(() => [] as Attachment[]);
      if (cancelled) return;
      setAttachments(list);
      let resolvedAny = false;
      for (const item of list) {
        if (!item.mimeType.startsWith('image/') || mediaUrlsRef.current.has(item.id)) continue;
        const bytes = await store.getAttachmentBytes(item.id).catch(() => null);
        if (!bytes || cancelled) continue;
        mediaUrlsRef.current.set(item.id, objectUrlFor(bytes, item.mimeType));
        resolvedAny = true;
      }
      if (resolvedAny && !cancelled) setEditorKey((key) => key + 1);
    })();
    return () => {
      cancelled = true;
    };
  }, [activeDocumentId, objectUrlFor, store]);

  const attachFile = useCallback(
    async (file: File): Promise<{ id: string; filename: string } | null> => {
      const documentId = activeDocumentIdRef.current;
      if (!documentId) return null;
      if (file.size > MAX_ATTACHMENT_BYTES) {
        setNotice(t('media.tooLarge'));
        return null;
      }
      const used = attachments.reduce((sum, item) => sum + item.byteSize, 0);
      if (!fitsBudget(used, file.size)) {
        setNotice(t('media.budgetFull'));
        return null;
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      const sniffed = sniffImageType(bytes);
      const claimsImage = file.type.startsWith('image/');
      if (claimsImage && !sniffed) {
        setNotice(t('media.notAnImage'));
        return null;
      }
      if (sniffed && bytes.byteLength > MAX_IMAGE_BYTES) {
        setNotice(t('media.imageTooLarge'));
        return null;
      }
      const record = await store.addAttachment({
        documentId,
        filename: safeAttachmentName(file.name || 'file'),
        mimeType: sniffed ?? (file.type || 'application/octet-stream'),
        bytes,
      });
      if (sniffed) mediaUrlsRef.current.set(record.id, objectUrlFor(bytes, sniffed));
      setAttachments((current) => [...current, record]);
      // The file is in the note already; its text is read behind the scenes.
      void indexFileRef.current?.(record);
      return { id: record.id, filename: record.filename };
    },
    [attachments, objectUrlFor, store, t],
  );
  attachFileRef.current = attachFile;

  /** A picture from the clipboard goes into the note, and is read at once. */
  const pasteImage = useCallback(
    async (file: File) => {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const named = new File([file], `screenshot-${stamp}.png`, { type: file.type || 'image/png' });
      const saved = await attachFile(named);
      if (!saved) return;
      const tab = tabsRef.current.find((candidate) => candidate.id === activeTabRef.current);
      if (tab?.editorType === 'rich') {
        richEditorRef.current?.insertImage(saved.id, saved.filename);
      } else {
        codeEditorRef.current?.insertBlock(`![${saved.filename}](attachment:${saved.id})\n`, 2);
      }
      setNotice(t('screenshot.saved', { name: saved.filename }));
    },
    [attachFile, t],
  );

  /** The hotkey: read the clipboard itself, for when nothing is focused to paste into. */
  const pasteScreenshot = useCallback(async () => {
    const clipboard = navigator.clipboard as Clipboard & { read?: () => Promise<ClipboardItem[]> };
    if (!clipboard?.read) {
      setNotice(t('screenshot.unsupported'));
      return;
    }
    try {
      const items = await clipboard.read();
      for (const item of items) {
        const type = item.types.find((value) => value.startsWith('image/'));
        if (!type) continue;
        const blob = await item.getType(type);
        await pasteImage(new File([blob], 'screenshot.png', { type }));
        return;
      }
      setNotice(t('screenshot.none'));
    } catch {
      setNotice(t('screenshot.blocked'));
    }
  }, [pasteImage, t]);
  pasteScreenshotRef.current = pasteScreenshot;

  const resolveAttachment = useCallback((id: string): string | null => mediaUrlsRef.current.get(id) ?? null, []);

  const deleteAttachment = useCallback(
    async (attachment: Attachment) => {
      await store.deleteAttachment(attachment.id).catch(() => undefined);
      const url = mediaUrlsRef.current.get(attachment.id);
      if (url) {
        URL.revokeObjectURL(url);
        mediaUrlsRef.current.delete(attachment.id);
      }
      setAttachments((current) => current.filter((item) => item.id !== attachment.id));
    },
    [store],
  );

  const openAttachment = useCallback(
    async (attachment: Attachment) => {
      const bytes = await store.getAttachmentBytes(attachment.id).catch(() => null);
      if (!bytes) {
        setNotice(t('media.missing'));
        return;
      }
      const url = objectUrlFor(bytes, attachment.mimeType);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = attachment.filename;
      anchor.rel = 'noopener';
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    },
    [objectUrlFor, store, t],
  );

  const addFilesFromPicker = useCallback(
    async (files: File[]) => {
      for (const file of files) await attachFile(file);
    },
    [attachFile],
  );

  // ---------------------------------------------------------- appearance ---
  // The document on screen decides its own paint and typography; nothing here
  // touches another document, and nothing here is global.
  const appearanceLayerRef = useRef(appearanceLayer);
  appearanceLayerRef.current = appearanceLayer;

  useEffect(() => {
    let cancelled = false;
    if (!activeDocumentId) {
      setAppearanceLayer({ background: null, typography: {} });
      return;
    }
    void (async () => {
      const prefs = await store.getDocumentPreferences(activeDocumentId).catch(() => null);
      if (cancelled) return;
      const stored = storedToAppearance(prefs);
      const customJson = (prefs as { customJson?: string | null } | null)?.customJson ?? null;
      customJsonRef.current = customJson ?? '{}';
      setElementFonts(elementFontsFromJson(customJson));
      const extras = fontExtrasFromJson(customJson);
      setAppearanceLayer({
        background: stored.background,
        typography: { ...stored.typography, ...extras },
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [activeDocumentId, store]);

  const appearance = useMemo(() => resolveDocumentAppearance(appearanceLayer), [appearanceLayer]);
  const appearanceStyle = useMemo(
    () => appearanceToStyle(appearance, resolvedTheme === 'dark' ? THEME_SURFACES.dark : THEME_SURFACES.light),
    [appearance, resolvedTheme],
  );
  const editorStyle = useMemo(
    () => ({ ...appearanceStyle.surface, '--noto-doc-color': appearanceStyle.textColor }),
    [appearanceStyle],
  );
  const editorSurfaceStyle = useMemo(() => {
    const style: Record<string, string> = { ...appearanceStyle.surface };
    if (appearanceStyle.text.fontFamily) style['--noto-doc-font'] = appearanceStyle.text.fontFamily;
    if (appearanceStyle.text.fontSize) style['--noto-doc-size'] = appearanceStyle.text.fontSize;
    // Text zoom multiplies the document size, so headings, code and body all follow.
    style['--noto-doc-size'] = `calc(${appearanceStyle.text.fontSize ?? '15px'} * ${textZoom})`;
    if (appearanceStyle.text.lineHeight) style['--noto-doc-line'] = appearanceStyle.text.lineHeight;
    // Heading and code faces ride on custom properties, so pass them through.
    if (appearanceStyle.text['--noto-heading-font']) {
      style['--noto-heading-font'] = appearanceStyle.text['--noto-heading-font'];
    }
    if (appearanceStyle.text['--noto-code-font']) {
      style['--noto-code-font'] = appearanceStyle.text['--noto-code-font'];
    }
    // Each element's own face, when it was given one.
    Object.assign(style, elementFontStyle(elementFonts));
    style['--noto-doc-color'] = appearanceStyle.textColor;
    if (appearanceStyle.text.textAlign) style.textAlign = appearanceStyle.text.textAlign;
    return style;
  }, [appearanceStyle, elementFonts, textZoom]);

  const appearanceTimer = useRef<number | null>(null);
  const saveAppearance = useCallback(
    (layer: { background: Background | null; typography: TypographyLayer }) => {
      const documentId = activeDocumentIdRef.current;
      if (!documentId) return;
      if (appearanceTimer.current !== null) window.clearTimeout(appearanceTimer.current);
      appearanceTimer.current = window.setTimeout(() => {
        appearanceTimer.current = null;
        const resolved = resolveDocumentAppearance(layer);
        const stored = appearanceToStored(resolved);
        const customJson = fontExtrasToJson(resolved.typography, customJsonRef.current);
        customJsonRef.current = customJson;
        void store
          .setDocumentPreferences({
            documentId,
            ...stored,
            editorTheme: null,
            wordWrap: null,
            customJson,
            updatedAt: Date.now(),
          })
          .catch((error: unknown) => console.error('NOTO appearance save failed', error));
      }, 250);
    },
    [store],
  );

  /** Sets one element's face and writes it with the rest of the appearance. */
  const updateElementFont = useCallback(
    (element: 'paragraph' | HeadingLevel, family: string | null) => {
      setElementFonts((current) => {
        const next: ElementFonts =
          element === 'paragraph'
            ? { ...current, paragraph: family }
            : { ...current, headings: { ...current.headings, [element]: family } };
        const documentId = activeDocumentIdRef.current;
        if (documentId) {
          const customJson = elementFontsToJson(next, customJsonRef.current);
          customJsonRef.current = customJson;
          void store
            .getDocumentPreferences(documentId)
            .then((prefs) => {
              const base = prefs ?? {
                documentId,
                backgroundJson: null,
                fontFamily: null,
                fontSizePx: null,
                fontWeight: null,
                fontColor: null,
                lineHeight: null,
                letterSpacingPx: null,
                paragraphSpacingPx: null,
                textAlign: null,
                editorTheme: null,
                wordWrap: null,
                customJson: null,
                updatedAt: Date.now(),
              };
              return store.setDocumentPreferences({ ...base, documentId, customJson, updatedAt: Date.now() });
            })
            .catch((error: unknown) => console.error('NOTO element font save failed', error));
        }
        return next;
      });
    },
    [store],
  );

  const updateAppearance = useCallback(
    (patch: { background?: Background; typography?: TypographyLayer }) => {
      const current = appearanceLayerRef.current;
      const next = {
        background: patch.background !== undefined ? patch.background : current.background,
        typography: patch.typography ? { ...current.typography, ...patch.typography } : current.typography,
      };
      appearanceLayerRef.current = next;
      setAppearanceLayer(next);
      saveAppearance(next);
    },
    [saveAppearance],
  );

  const resetAppearance = useCallback(() => {
    const next = { background: null, typography: {} };
    appearanceLayerRef.current = next;
    setAppearanceLayer(next);
    saveAppearance(next);
  }, [saveAppearance]);

  if (bootError) {
    return (
      <div className="noto-app" style={{ padding: 24 }}>
        <h1>NOTO</h1>
        <p>Storage failed to start: {bootError}</p>
      </div>
    );
  }

  if (!ready) {
    return <div className="noto-app" style={{ padding: 24 }}>NOTO…</div>;
  }

  return (
    <>
    <Shell
      t={t}
      locale={locale}
      dir={dir}
      platform={platform}
      menus={menus}
      onOpenSearch={() => void openSearch()}
      searchOpen={searchOpen}
      tabs={tabViews}
      groups={[]}
      theme={resolvedTheme}
      activeTabId={activeTabId}
      canReopen={canReopen}
      onSelectTab={(id) => void openTab(id)}
      onCloseTab={(id) => void closeTabById(id)}
      onNewTab={() => void addDocument({})}
      onReorderTab={(id, index) => void reorderTab(id, index)}
      onTogglePinTab={(id) => void togglePin(id)}
      onRenameTab={(id, value) => void renameTab(id, value)}
      onCloseOthers={(id) => void closeMany(planCloseOthers(tabsRef.current, id))}
      onCloseToRight={(id) => void closeMany(planCloseToRight(tabsRef.current, id))}
      onReopenClosed={() => void reopenClosed()}
      onDuplicateTab={(id) => void duplicateTab(id)}
      onCreateGroup={() => void createGroup()}
      onRenameGroup={(id, name) => void updateGroup(id, { name })}
      onSetGroupColor={(id, token) =>
        void updateGroup(id, {
          colorToken: token,
          colorHex: GROUP_PALETTE[token as keyof typeof GROUP_PALETTE]?.[resolvedTheme] ?? '#4b5563',
        })
      }
      onSetGroupIcon={(id, icon) => void updateGroup(id, { icon })}
      onToggleGroupCollapsed={(id) => {
        const group = groupsRef.current.find((candidate) => candidate.id === id);
        if (group) void updateGroup(id, { collapsed: !group.collapsed });
      }}
      onToggleGroupPinned={(id) => {
        const group = groupsRef.current.find((candidate) => candidate.id === id);
        if (group) void updateGroup(id, { pinned: !group.pinned });
      }}
      onDeleteGroup={(id) => void deleteGroup(id)}
      onMoveTabToGroup={(tabId, groupId) => void moveTabToGroup(tabId, groupId)}
      onTabContextMenu={openTabMenu}
      onGroupContextMenu={openGroupMenu}
      onEditorContextMenu={openEditorMenu}
      renameRequestId={renameRequestId}
      contextMenu={<ContextMenuHost state={menu} t={t} onClose={() => setMenu(null)} />}
      appearancePanel={
        appearanceOpen && activeTab ? (
          <AppearancePanel
            t={t}
            locale={locale}
            background={appearance.background}
            typography={appearance.typography}
            contrast={{ ratio: appearanceStyle.requestedRatio, requestedColorRejected: appearanceStyle.requestedColorRejected }}
            onChangeBackground={(background) => updateAppearance({ background })}
            onChangeTypography={(typography) => updateAppearance({ typography })}
            elementFonts={elementFonts}
            onChangeElementFont={updateElementFont}
            onReset={resetAppearance}
            onClose={() => setAppearanceOpen(false)}
          />
        ) : null
      }
      editorSurfaceStyle={editorSurfaceStyle}
      libraryPanel={
        libraryOpen ? (
          <LibraryPanel
            t={t}
            workspaces={workspaces}
            activeWorkspaceId={activeWorkspaceId}
            folders={folders}
            documents={workspaceDocs}
            activeDocumentId={activeTab?.documentId ?? null}
            onSwitchWorkspace={(id) => {
              if (id !== activeWorkspaceId) void openWorkspace(id);
            }}
            onCreateWorkspace={(name) => void createWorkspace(name)}
            onRenameWorkspace={(id, name) => void renameWorkspaceById(id, name)}
            onDeleteWorkspace={(id) => void deleteWorkspaceById(id)}
            onCreateFolder={(name, parentId) => void createFolder(name, parentId)}
            onRenameFolder={(id, name) => void renameFolderById(id, name)}
            onDeleteFolder={(id) => void deleteFolderById(id)}
            onOpenDocument={(id) => void openDocumentById(id)}
            onMoveDocument={(documentId, folderId) => void moveDocumentToFolder(documentId, folderId)}
            onClose={() => setLibraryOpen(false)}
          />
        ) : null
      }
      syncPanel={
        syncOpen ? (
          <SyncPanel
            t={t}
            configured={Boolean(syncSettings)}
            url={syncSettings?.url ?? null}
            pending={syncPending}
            conflicts={syncConflicts.map(conflictForPanel)}
            notice={syncNotice}
            attachments={attachments.map((attachment) => ({
              id: attachment.id,
              filename: attachment.filename,
              size: formatBytes(attachment.byteSize),
            }))}
            uploadedCount={syncUploaded.length}
            uploadStatus={syncUploadStatus}
            onSimulateUpload={() => void simulateUploads()}
            onUploadFiles={() => void uploadAttachmentsToServer()}
            sessionEmail={syncSession?.email ?? null}
            authNotice={authNotice}
            authBusy={authBusy}
            onSignIn={(email, password) => void signIn(email, password)}
            onSignUp={(email, password) => void signUp(email, password)}
            onSignOut={() => void signOut()}
            onPushNow={() => void pushNow()}
            onPullNow={() => void pullNow()}
            pushNotice={pushNotice}
            onConnect={connectSync}
            onDisconnect={disconnectSync}
            onSimulate={simulateSecondDevice}
            onResolve={settleConflict}
            onClose={() => setSyncOpen(false)}
          />
        ) : null
      }
      attachmentsPanel={
        historyOpen ? (
          <HistoryPanel
            t={t}
            locale={locale}
            snapshots={historyList}
            current={text}
            onRestore={restoreSnapshot}
            onCopy={(snapshot) => {
              void navigator.clipboard.writeText(snapshot.text).then(
                () => setNotice(t('history.copied')),
                () => setNotice(t('snippets.copyFailed')),
              );
            }}
            onClose={() => setHistoryOpen(false)}
          />
        ) : timelineOpen ? (
          <TimelinePanel
            t={t}
            days={dailyList}
            today={todayIso}
            onOpen={(note) => {
              setTimelineOpen(false);
              void openDocumentByIdRef.current?.(note.id);
            }}
            onOpenToday={() => void openTodayNote()}
            onClose={() => setTimelineOpen(false)}
          />
        ) : kanbanOpen ? (
          <KanbanPanel
            t={t}
            cards={kanbanCardList}
            noteTitle={title || t('doc.untitled')}
            onMove={moveCard}
            onClose={() => setKanbanOpen(false)}
          />
        ) : promptsOpen ? (
          <PromptsPanel
            t={t}
            prompts={shownPrompts}
            query={promptQuery}
            onQueryChange={setPromptQuery}
            onCopy={copyPrompt}
            onNew={() => void newPrompt()}
            onEdit={(prompt) => {
              setPromptsOpen(false);
              void openDocumentByIdRef.current?.(prompt.noteId);
            }}
            onClose={() => setPromptsOpen(false)}
          />
        ) : snippetsOpen ? (
          <SnippetsPanel
            t={t}
            snippets={shownSnippets}
            languages={snippetLanguages(snippetList)}
            query={snippetQuery}
            onQueryChange={setSnippetQuery}
            onCopy={copySnippet}
            onOpen={(snippet) => {
              setSnippetsOpen(false);
              void openDocumentByIdRef.current?.(snippet.noteId);
            }}
            onClose={() => setSnippetsOpen(false)}
          />
        ) : outlineOpen && activeTab ? (
          <OutlinePanel
            t={t}
            headings={outline}
            currentIndex={null}
            onPick={pickHeading}
            onClose={() => setOutlineOpen(false)}
          />
        ) : attachmentsOpen && activeTab ? (
          <AttachmentsPanel
            t={t}
            attachments={attachments}
            onInsertImage={(attachment) => {
              richEditorRef.current?.insertImage(attachment.id, attachment.filename);
              setAttachmentsOpen(false);
            }}
            onOpen={(attachment) => void openAttachment(attachment)}
            onDelete={(attachment) => void deleteAttachment(attachment)}
            onAddFiles={() => fileInputRef.current?.click()}
            textStates={Object.fromEntries(
              Object.entries(fileText).map(([id, entry]) => [id, entry.state]),
            )}
            onClose={() => setAttachmentsOpen(false)}
          />
        ) : null
      }
      notice={notice}
      editorStyle={editorStyle}
      editor={
        activeTab?.editorType === 'rich' ? (
          <RichEditor
            ref={richEditorRef}
            onAttachFile={attachFile}
            onPasteImage={() => void pasteImageFromClipboard()}
            resolveAttachment={resolveAttachment}
            onNotice={(message) => setNotice(message)}
            key={`${activeTab.id}:${editorKey}`}
            documentKey={`${activeTab.id}:${editorKey}`}
            content={richRef.current ?? markdownToRich(text)}
            dir={dir}
            textZoom={textZoom}
            ariaLabel="Rich document text"
            onChange={(json, markdown) => {
              richRef.current = json;
              textRef.current = markdown;
              setText(markdown);
              setSaveState('unsaved');
              scheduleSave();
            }}
          />
        ) : activeTab ? (
          <CodeEditor
            key={activeTab.id}
            ref={codeEditorRef}
            resolveAttachment={resolveAttachment}
            mediaVersion={editorKey}
            tableSourceLabel={t('table.editSource')}
            value={text}
            onChange={(value) => {
              textRef.current = value;
              setText(value);
              setSaveState('unsaved');
              if (!tabsRef.current.find((tab) => tab.id === activeTabRef.current)?.dirty) {
                setTabsAndRef(
                  tabsRef.current.map((tab) =>
                    tab.id === activeTabRef.current ? { ...tab, dirty: true } : tab,
                  ),
                );
              }
              scheduleSave();
            }}
            onCursorChange={(selection) => {
              cursorRef.current = selection;
            }}
            initialSelection={activeTab.cursor}
            initialScrollTop={activeTab.cursor?.scrollTop ?? 0}
            dir={dir}
            textZoom={textZoom}
            dark={resolvedTheme === 'dark' || appearanceStyle.darkSurface}
            wordWrap={wordWrap}
            ariaLabel="Document text"
          />
        ) : null
      }
      title={title}
      onTitleChange={(value) => {
        titleRef.current = value;
        setTitle(value);
        setSaveState('unsaved');
        scheduleSave();
      }}
      saveState={saveState}
      syncPending={syncPending}
      sidebarOpen={sidebarOpen}
      onToggleSidebar={() => setSidebarOpen((current) => !current)}
      sidebar={
        sidebarOpen ? (
          <Sidebar
            t={t}
            workspaces={workspaces}
            activeWorkspaceId={activeWorkspaceId}
            folders={folders}
            documents={workspaceDocs}
            activeDocumentId={activeTab?.documentId ?? null}
            onSwitchWorkspace={(id) => {
              if (id !== activeWorkspaceId) void openWorkspace(id);
            }}
            onOpenDocument={(id) => void openDocumentById(id)}
            onCreateDocument={(folderId) => void addDocument({ folderId })}
            onCreateFolder={(name, parentId) => void createFolder(name, parentId)}
            onRenameFolder={(id, name) => void renameFolderById(id, name)}
            onHide={() => setSidebarOpen(false)}
          />
        ) : null
      }
      quickControls={
        <QuickControls
          t={t}
          openRequest={quickRequest}
          typography={appearance.typography}
          onChangeTypography={(patch) => updateAppearance({ typography: patch })}
          zoom={textZoom}
          onZoomIn={() => setTextZoom((z) => clampZoom(z + ZOOM_STEP))}
          onZoomOut={() => setTextZoom((z) => clampZoom(z - ZOOM_STEP))}
          onZoomReset={() => setTextZoom(1)}
          dirOverride={dirOverride}
          onSetDirection={setDirOverride}
          theme={theme}
          onSetTheme={setTheme}
        />
      }
      shortcuts={{ open: shortcutsOpen, onClose: () => setShortcutsOpen(false) }}
      pwa={{
        canInstall,
        onInstall: () => void promptInstall(),
        updateReady,
        onReload: () => window.location.reload(),
      }}
      textZoom={textZoom}
      dirOverride={dirOverride}
      onZoomIn={() => setTextZoom((z) => clampZoom(z + ZOOM_STEP))}
      onZoomOut={() => setTextZoom((z) => clampZoom(z - ZOOM_STEP))}
      onZoomReset={() => setTextZoom(1)}
      onSetDirOverride={setDirOverride}
      wordCount={wordCount}
      lineCount={lineCount}
      rev={rev}
      engine={store.engine}
      about={{
        open: aboutOpen,
        title: t('about.title'),
        body: t('about.body'),
        onClose: () => setAboutOpen(false),
      }}
      windowControls={windowControls}
    />
    {recovery.length > 0 && (
      <RecoveryBanner
        t={t}
        count={recovery.length}
        onRestore={() => void restoreJournal()}
        onDiscard={() => void discardJournal()}
      />
    )}
    <ConfirmDialog
      open={switchAsk !== null}
      title={t('confirm.switchRich.title')}
      body={t('confirm.switchRich.body', {
        reasons: (switchAsk?.reasons ?? []).map((reason) => t(`richLoss.${reason}`)).join(locale === 'ar' ? '، ' : ', '),
      })}
      confirmLabel={t('action.continue')}
      cancelLabel={t('action.cancel')}
      onConfirm={() => {
        const ask = switchAsk;
        setSwitchAsk(null);
        if (ask) void applyEditorSwitch(ask.tabId, 'rich', { normalise: true });
      }}
      onCancel={() => setSwitchAsk(null)}
    />
    {projectDialog && (
      <div className="noto-modal-backdrop" role="presentation" onClick={() => setProjectDialog(null)}>
        <form
          className="noto-modal noto-table-dialog"
          role="dialog"
          aria-modal="true"
          aria-label={t('action.setProject')}
          onClick={(event) => event.stopPropagation()}
          onSubmit={(event) => {
            event.preventDefault();
            const value = projectDialog.value;
            setProjectDialog(null);
            void saveProject(value);
          }}
        >
          <h2>{t('project.dialogTitle')}</h2>
          <label className="noto-table-field">
            <span>{t('project.name')}</span>
            <input
              className="noto-project-input"
              value={projectDialog.value}
              placeholder={t('project.placeholder')}
              list="noto-projects"
              autoFocus
              onChange={(event) => setProjectDialog({ value: event.target.value })}
            />
          </label>
          <datalist id="noto-projects">
            {projectNames(projects).map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          <div className="noto-table-actions">
            <button type="button" className="noto-ghost" onClick={() => setProjectDialog(null)}>
              {t('action.cancel')}
            </button>
            <button type="submit" className="noto-primary">
              {t('project.save')}
            </button>
          </div>
        </form>
      </div>
    )}
    {tableDialog && (
      <div className="noto-modal-backdrop" role="presentation" onClick={() => setTableDialog(null)}>
        <form
          className="noto-modal noto-table-dialog"
          role="dialog"
          aria-modal="true"
          aria-label={t('action.insertTable')}
          onClick={(event) => event.stopPropagation()}
          onSubmit={(event) => {
            event.preventDefault();
            const rows = Math.max(2, Math.min(200, Number(tableDialog.rows) || 2));
            const columns = Math.max(1, Math.min(30, Number(tableDialog.columns) || 1));
            setTableDialog(null);
            insertTable(rows, columns);
          }}
        >
          <h2>{t('action.insertTable')}</h2>
          <label className="noto-table-field">
            <span>{t('table.rows')}</span>
            <input
              type="number"
              min={2}
              max={200}
              value={tableDialog.rows}
              onChange={(event) => setTableDialog({ ...tableDialog, rows: Number(event.target.value) })}
              autoFocus
            />
          </label>
          <label className="noto-table-field">
            <span>{t('table.columns')}</span>
            <input
              type="number"
              min={1}
              max={30}
              value={tableDialog.columns}
              onChange={(event) => setTableDialog({ ...tableDialog, columns: Number(event.target.value) })}
            />
          </label>
          <div className="noto-table-actions">
            <button type="button" className="noto-ghost" onClick={() => setTableDialog(null)}>
              {t('action.cancel')}
            </button>
            <button type="submit" className="noto-primary">
              {t('table.insert')}
            </button>
          </div>
        </form>
      </div>
    )}
    {fileView && (
      <FileTextView
        t={t}
        filename={fileView.filename}
        noteTitle={fileView.noteTitle}
        text={fileText[fileView.attachmentId]?.text ?? ''}
        query={searchQuery}
        index={fileView.index}
        onOpenFile={() => {
          void store
            .listAttachments(fileView.noteId)
            .then((list) => {
              const attachment = list.find((item) => item.id === fileView.attachmentId);
              if (attachment) void openAttachment(attachment);
            })
            .catch(() => undefined);
        }}
        onClose={() => setFileView(null)}
      />
    )}
    {searchOpen && (
      <SearchPanel
        t={t}
        query={searchQuery}
        onQueryChange={setSearchQuery}
        rows={searchRows}
        hits={
          searchResults.reduce((total, result) => total + result.matches.length, 0) +
          searchFiles.reduce((total, file) => total + findMatches(file.text, searchQuery).length, 0)
        }
        notes={searchResults.length + searchFiles.length}
        busy={searchBusy}
        onPick={(row) => void pickSearchRow(row)}
        saved={savedSearches}
        onSave={saveSearch}
        onPickSaved={(query) => setSearchQuery(query)}
        onRemoveSaved={forgetSearch}
        onClose={() => setSearchOpen(false)}
      />
    )}
    {paletteOpen && (
      <Palette
        t={t}
        query={paletteQuery}
        onQueryChange={setPaletteQuery}
        items={paletteItems}
        onPick={pickPaletteItem}
        onClose={() => setPaletteOpen(false)}
      />
    )}
    {backupHandle && backupState !== 'granted' && !backupHidden && (
      <div className="noto-bar noto-backup-bar" role="status">
        <span className="noto-bar-text">
          {backupState === 'denied'
            ? t('backup.denied', { name: backupHandle.name })
            : t('backup.renew', { name: backupHandle.name })}
        </span>
        <button type="button" className="noto-primary" onClick={() => void allowBackup()}>
          {t('backup.allow')}
        </button>
        <button type="button" className="noto-ghost" onClick={() => setBackupHidden(true)}>
          {t('backup.notNow')}
        </button>
      </div>
    )}
    {storageWarn !== null && !storageHidden && (
      <div className="noto-bar noto-storage-bar" role="status">
        <span className="noto-bar-text">{t('storage.warn', { percent: Math.round(storageWarn * 100) })}</span>
        <button type="button" className="noto-primary" onClick={() => void exportArchive()}>
          {t('action.exportAll')}
        </button>
        <button type="button" className="noto-ghost" onClick={() => setStorageHidden(true)}>
          {t('action.close')}
        </button>
      </div>
    )}
    {hitState && hitState.matches.length > 1 && hitState.documentId === activeDocumentId && (
      <div className="noto-hit-bar" role="status">
        <span className="noto-hit-count">
          {t('search.hitOf', { index: hitState.index + 1, total: hitState.matches.length })}
        </span>
        <button type="button" onClick={() => stepHit(-1)} aria-label={t('search.step')}>
          &#8593;
        </button>
        <button type="button" onClick={() => stepHit(1)} aria-label={t('search.step')}>
          &#8595;
        </button>
        <button type="button" onClick={() => setHitState(null)} aria-label={t('action.close')}>
          &#215;
        </button>
      </div>
    )}
    {printOpen && (
      <div className="noto-print-sheet" aria-hidden="true">
        <h1 className="noto-print-title">{title || t('doc.untitled')}</h1>
        <div
          className="noto-print-body"
          dangerouslySetInnerHTML={{ __html: markdownToPrintHtml(withoutLeadingTitle(title, text)) }}
        />
      </div>
    )}
    <input
      ref={importInputRef}
      type="file"
      accept=".zip,application/zip"
      className="noto-rich-file noto-archive-file"
      aria-label={t('action.importArchive')}
      onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (file) void importArchive(file);
      }}
    />
    <input
      ref={fileInputRef}
      type="file"
      multiple
      className="noto-rich-file"
      aria-label="Files"
      onChange={(event) => {
        const files = Array.from(event.target.files ?? []);
        event.target.value = '';
        void addFilesFromPicker(files);
      }}
    />
    </>
  );
}
