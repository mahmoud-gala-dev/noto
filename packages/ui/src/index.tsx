import { useEffect, useRef, useState } from 'react';
import type { Direction, Locale, Translator } from '@noto/i18n';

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

export interface TabView {
  id: string;
  title: string;
  dirty: boolean;
}

export type SaveState = 'saved' | 'saving' | 'unsaved';

export interface ShellProps {
  t: Translator;
  locale: Locale;
  dir: Direction;
  platform: 'web' | 'desktop';
  menus: MenuGroup[];
  tabs: TabView[];
  activeTabId: string | null;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onNewTab: () => void;
  title: string;
  onTitleChange: (value: string) => void;
  text: string;
  onTextChange: (value: string) => void;
  saveState: SaveState;
  wordCount: number;
  rev: number;
  engine: string;
  onSave: () => void;
  about: { open: boolean; title: string; body: string; onClose: () => void };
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
                    role="menuitem"
                    className="noto-menu-item"
                    disabled={item.disabled}
                    aria-checked={item.checked}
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
  const { t, dir, locale, platform, tabs, activeTabId, saveState } = props;
  const saveLabel =
    saveState === 'saving' ? t('status.saving') : saveState === 'unsaved' ? t('status.unsaved') : t('status.saved');

  return (
    <div className="noto-app" dir={dir} lang={locale}>
      <header className="noto-header">
        <div className="noto-brand">
          <LogoMark />
          <span className="noto-name">{t('app.name')}</span>
          <span className="noto-tagline">{t('app.tagline')}</span>
        </div>
        <MenuBar menus={props.menus} />
        <div className="noto-header-right">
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

      <div className="noto-tabbar" role="tablist" aria-label="Documents">
        {tabs.map((tab) => (
          <div
            key={tab.id}
            role="tab"
            aria-selected={tab.id === activeTabId}
            tabIndex={tab.id === activeTabId ? 0 : -1}
            className={`noto-tab ${tab.id === activeTabId ? 'is-active' : ''}`}
            onClick={() => props.onSelectTab(tab.id)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') props.onSelectTab(tab.id);
            }}
          >
            <span className="noto-tab-title">{tab.title || t('doc.untitled')}</span>
            {tab.dirty && <span className="noto-tab-dirty" aria-label="unsaved" />}
            <button
              type="button"
              className="noto-tab-close"
              aria-label={`${t('action.closeTab')}: ${tab.title}`}
              onClick={(event) => {
                event.stopPropagation();
                props.onCloseTab(tab.id);
              }}
            >
              &#215;
            </button>
          </div>
        ))}
        <button type="button" className="noto-tab-new" onClick={props.onNewTab} aria-label={t('action.newDocument')}>
          +
        </button>
      </div>

      <main className="noto-main">
        {activeTabId ? (
          <section className="noto-editor" aria-label="Editor">
            <input
              className="noto-title"
              value={props.title}
              placeholder={t('doc.untitled')}
              onChange={(event) => props.onTitleChange(event.target.value)}
              aria-label="Document title"
            />
            <textarea
              className="noto-text"
              value={props.text}
              onChange={(event) => props.onTextChange(event.target.value)}
              spellCheck={false}
              aria-label="Document text"
            />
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

      <footer className="noto-status">
        <span>{saveLabel}</span>
        <span className="noto-sep" aria-hidden="true">
          ·
        </span>
        <span>
          {props.wordCount} {t('status.words')}
        </span>
        <span className="noto-sep" aria-hidden="true">
          ·
        </span>
        <span>
          {t('status.rev')} {props.rev}
        </span>
        <span className="noto-status-right">
          <span>{t('status.local')}</span>
          <span className="noto-sep" aria-hidden="true">
            ·
          </span>
          <span>
            {t('status.engine')}: <bdi>{props.engine}</bdi>
          </span>
        </span>
      </footer>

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
