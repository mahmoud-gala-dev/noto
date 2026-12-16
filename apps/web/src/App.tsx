import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createTranslator, directionFor, type Locale } from '@noto/i18n';
import type { DocumentRecord } from '@noto/shared-types';
import { RevConflictError, type StorePort } from '@noto/storage';
import { Shell, type MenuGroup, type SaveState, type TabView } from '@noto/ui';

const WELCOME = `مرحباً بك في نوتو.
Welcome to NOTO.

- كل تبويب مستند حقيقي محفوظ، والكتابة بتتحفظ لوحدها.
- Every tab is a real document, and your text saves as you type.
- جرّب: ملف > مستند جديد، عرض > اللغة، عرض > المظهر.
- Try: File > New document, View > Language, View > Theme.
`;

type ThemeMode = 'light' | 'dark' | 'system';

interface OpenTab {
  id: string;
  documentId: string;
  title: string;
  dirty: boolean;
}

const SAVE_DEBOUNCE_MS = 600;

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
  const [tabs, setTabs] = useState<OpenTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [title, setTitle] = useState('');
  const [rev, setRev] = useState(1);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [aboutOpen, setAboutOpen] = useState(false);

  const t = useMemo(() => createTranslator(locale), [locale]);
  const dir = directionFor(locale);

  const workspaceRef = useRef<string | null>(null);
  const sessionRef = useRef<string | null>(null);
  const docRef = useRef<DocumentRecord | null>(null);
  const tabsRef = useRef<OpenTab[]>([]);
  const activeTabRef = useRef<string | null>(null);
  const textRef = useRef('');
  const titleRef = useRef('');
  const revRef = useRef(1);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prefLoadedRef = useRef(false);

  useEffect(() => {
    tabsRef.current = tabs;
  }, [tabs]);

  useEffect(() => {
    activeTabRef.current = activeTabId;
  }, [activeTabId]);

  const applyRecord = useCallback((record: DocumentRecord) => {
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
      if (bodyChanged) {
        record = await store.saveBody(current.id, { text: nextText, format: 'text' }, revRef.current);
      }
      if (titleChanged) {
        const renamed = await store.renameDocument(record.id, nextTitle);
        record = { ...record, ...renamed };
      }
      docRef.current = record;
      revRef.current = record.rev;
      setRev(record.rev);
      setSaveState('saved');
      setTabs((prev) =>
        prev.map((tab) =>
          tab.id === activeTabRef.current
            ? { ...tab, title: record.title, dirty: false }
            : tab,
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
      setSaveState('unsaved');
      throw error;
    }
  }, [store]);

  const scheduleSave = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      void persist().catch((error: unknown) => {
        console.error('NOTO save failed', error);
      });
    }, SAVE_DEBOUNCE_MS);
  }, [persist]);

  const openTab = useCallback(
    async (tabId: string) => {
      const tab = tabsRef.current.find((candidate) => candidate.id === tabId);
      if (!tab) return;
      await persist().catch(() => undefined);
      const record = await store.getDocument(tab.documentId);
      if (!record) return;
      applyRecord(record);
      setActiveTabId(tabId);
      setSaveState('saved');
    },
    [applyRecord, persist, store],
  );

  const createDocument = useCallback(
    async (seed: boolean) => {
      const workspaceId = workspaceRef.current;
      const sessionId = sessionRef.current;
      if (!workspaceId || !sessionId) return;
      let record = await store.createDocument({ workspaceId, title: t('doc.untitled') });
      if (seed) {
        record = await store.saveBody(record.id, { text: WELCOME, format: 'text' }, record.rev);
      }
      const tab = await store.upsertTab({ sessionId, documentId: record.id });
      const openTabRecord: OpenTab = {
        id: tab.id,
        documentId: record.id,
        title: record.title,
        dirty: false,
      };
      setTabs((prev) => [...prev, openTabRecord]);
      tabsRef.current = [...tabsRef.current, openTabRecord];
      applyRecord(record);
      setActiveTabId(tab.id);
      setSaveState('saved');
    },
    [applyRecord, store, t],
  );

  const closeTab = useCallback(
    async (tabId: string) => {
      await persist().catch(() => undefined);
      const currentTabs = tabsRef.current;
      const index = currentTabs.findIndex((tab) => tab.id === tabId);
      await store.deleteTab(tabId);
      const nextTabs = currentTabs.filter((tab) => tab.id !== tabId);
      setTabs(nextTabs);
      tabsRef.current = nextTabs;
      if (activeTabRef.current === tabId) {
        const neighbour = nextTabs[Math.max(0, index - 1)];
        if (neighbour) {
          await openTab(neighbour.id);
        } else {
          docRef.current = null;
          setActiveTabId(null);
          setText('');
          setTitle('');
          setSaveState('saved');
        }
      }
    },
    [openTab, persist, store],
  );

  // Boot: workspace, session, preferences, tabs.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const workspace = await store.ensureDefaultWorkspace();
        workspaceRef.current = workspace.id;
        const session = await store.getActiveSession();
        sessionRef.current = session.id;
        const preferences = await store.getPreference<{ theme?: ThemeMode; locale?: Locale }>('ui');
        if (preferences?.theme) setTheme(preferences.theme);
        if (preferences?.locale === 'ar' || preferences?.locale === 'en') setLocale(preferences.locale);
        prefLoadedRef.current = true;
        const storedTabs = await store.listTabs(session.id);
        const open: OpenTab[] = [];
        for (const tab of storedTabs) {
          const record = await store.getDocument(tab.documentId);
          if (record) {
            open.push({
              id: tab.id,
              documentId: record.id,
              title: record.title,
              dirty: tab.dirty,
            });
          }
        }
        if (cancelled) return;
        if (open.length === 0) {
          setReady(true);
          await createDocument(true);
        } else {
          setTabs(open);
          tabsRef.current = open;
          setReady(true);
          const first = open[0];
          if (first) await openTab(first.id);
        }
      } catch (error) {
        if (!cancelled) setBootError(String(error));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [createDocument, openTab, store]);

  // Theme: app-level only, never a document background.
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const resolved = theme === 'system' ? (media.matches ? 'dark' : 'light') : theme;
      document.documentElement.dataset.theme = resolved;
    };
    apply();
    if (theme !== 'system') return;
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);

  // Language: direction and lang attribute, and the preference it implies.
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = dir;
    if (!prefLoadedRef.current) return;
    void store.setPreference('ui', { theme, locale });
  }, [dir, locale, store, theme]);

  useEffect(() => {
    if (!prefLoadedRef.current) return;
    void store.setPreference('ui', { theme, locale });
  }, [theme, locale, store]);

  const saveNow = useCallback(() => {
    void persist().catch((error: unknown) => console.error('NOTO save failed', error));
  }, [persist]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      if (!mod) return;
      const key = event.key.toLowerCase();
      if (key === 'n') {
        event.preventDefault();
        void createDocument(false);
      } else if (key === 's') {
        event.preventDefault();
        saveNow();
      } else if (key === 'w' && activeTabRef.current) {
        event.preventDefault();
        void closeTab(activeTabRef.current);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [closeTab, createDocument, saveNow]);

  const menus: MenuGroup[] = useMemo(
    () => [
      {
        id: 'file',
        label: t('menu.file'),
        items: [
          { id: 'new', label: t('action.newDocument'), onSelect: () => void createDocument(false) },
          { id: 'save', label: t('action.saveNow'), onSelect: saveNow },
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
        ],
      },
      {
        id: 'help',
        label: t('menu.help'),
        items: [{ id: 'about', label: t('about.title'), onSelect: () => setAboutOpen(true) }],
      },
    ],
    [createDocument, locale, saveNow, t, theme],
  );

  const tabViews: TabView[] = tabs.map((tab) => ({
    id: tab.id,
    title: tab.title || t('doc.untitled'),
    dirty: tab.dirty,
  }));

  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;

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
    <Shell
      t={t}
      locale={locale}
      dir={dir}
      platform={platform}
      menus={menus}
      tabs={tabViews}
      activeTabId={activeTabId}
      onSelectTab={(id) => void openTab(id)}
      onCloseTab={(id) => void closeTab(id)}
      onNewTab={() => void createDocument(false)}
      title={title}
      onTitleChange={(value) => {
        titleRef.current = value;
        setTitle(value);
        setSaveState('unsaved');
        scheduleSave();
      }}
      text={text}
      onTextChange={(value) => {
        textRef.current = value;
        setText(value);
        setSaveState('unsaved');
        scheduleSave();
      }}
      saveState={saveState}
      wordCount={wordCount}
      rev={rev}
      engine={store.engine}
      onSave={saveNow}
      about={{
        open: aboutOpen,
        title: t('about.title'),
        body: t('about.body'),
        onClose: () => setAboutOpen(false),
      }}
      windowControls={windowControls}
    />
  );
}
