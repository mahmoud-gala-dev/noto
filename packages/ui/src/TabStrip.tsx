import { useCallback, useEffect, useRef, useState } from 'react';
import type { Direction, Translator } from '@noto/i18n';

export interface TabView {
  id: string;
  title: string;
  dirty: boolean;
  pinned: boolean;
}

export interface TabStripProps {
  tabs: TabView[];
  activeTabId: string | null;
  dir: Direction;
  t: Translator;
  canReopen: boolean;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onNew: () => void;
  onReorder: (id: string, targetIndex: number) => void;
  onTogglePin: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onCloseOthers: (id: string) => void;
  onCloseToRight: (id: string) => void;
  onReopen: () => void;
  onDuplicate: (id: string) => void;
}

interface DragState {
  id: string;
  startX: number;
  active: boolean;
}

/**
 * The tab strip. Reordering is pointer based rather than HTML5 drag and drop,
 * because pointer events give an exact insertion index, work the same in RTL,
 * and are scriptable in the end-to-end tests.
 */
export function TabStrip(props: TabStripProps) {
  const { tabs, activeTabId, dir, t } = props;
  const stripRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [listOpen, setListOpen] = useState(false);

  const pinnedCount = tabs.filter((tab) => tab.pinned).length;

  const indexFromX = useCallback(
    (clientX: number, movingId: string): number => {
      const strip = stripRef.current;
      if (!strip) return 0;
      const elements = Array.from(strip.querySelectorAll<HTMLElement>('[data-tab-id]'));
      let boundary = 0;
      elements.forEach((element) => {
        const rect = element.getBoundingClientRect();
        const middle = rect.left + rect.width / 2;
        const past = dir === 'rtl' ? clientX < middle : clientX > middle;
        if (past) boundary += 1;
      });
      const ownIndex = elements.findIndex((element) => element.dataset.tabId === movingId);
      let target = ownIndex !== -1 && boundary > ownIndex ? boundary - 1 : boundary;
      const moving = tabs.find((tab) => tab.id === movingId);
      const pinnedInRest = tabs.filter((tab) => tab.id !== movingId && tab.pinned).length;
      const restLength = tabs.length - 1;
      if (moving?.pinned) target = Math.min(target, pinnedInRest);
      else target = Math.max(target, pinnedInRest);
      return Math.max(0, Math.min(target, restLength));
    },
    [dir, tabs],
  );

  const endDrag = useCallback(
    (commit: boolean) => {
      const drag = dragRef.current;
      const target = dropIndex;
      dragRef.current = null;
      setDraggingId(null);
      setDropIndex(null);
      if (commit && drag?.active && target !== null) props.onReorder(drag.id, target);
    },
    [dropIndex, props],
  );

  useEffect(() => {
    if (!activeTabId) return;
    const strip = stripRef.current;
    const element = strip?.querySelector<HTMLElement>(`[data-tab-id="${activeTabId}"]`);
    if (!strip || !element) return;
    // Scroll the strip itself, never the document: scrollIntoView would move the
    // whole page and hide the header.
    const left = element.offsetLeft;
    const right = left + element.offsetWidth;
    if (left < strip.scrollLeft) strip.scrollLeft = left - 8;
    else if (right > strip.scrollLeft + strip.clientWidth) {
      strip.scrollLeft = right - strip.clientWidth + 8;
    }
  }, [activeTabId, tabs.length]);

  useEffect(() => {
    if (!draggingId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') endDrag(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [draggingId, endDrag]);

  const dropBoundaryTabId =
    dropIndex === null
      ? null
      : (() => {
          const withoutDragged = tabs.filter((tab) => tab.id !== draggingId);
          return withoutDragged[dropIndex]?.id ?? null;
        })();

  return (
    <div className="noto-tabbar-wrap">
      <div className="noto-tabbar" role="tablist" aria-label="Documents" ref={stripRef}>
        {tabs.map((tab) => {
          const isRenaming = renamingId === tab.id;
          return (
            <div
              key={tab.id}
              data-tab-id={tab.id}
              role="tab"
              aria-selected={tab.id === activeTabId}
              tabIndex={tab.id === activeTabId ? 0 : -1}
              className={[
                'noto-tab',
                tab.id === activeTabId ? 'is-active' : '',
                tab.id === draggingId ? 'is-dragging' : '',
                tab.pinned ? 'is-pinned' : '',
                dropBoundaryTabId === tab.id ? 'is-drop-before' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              onPointerDown={(event) => {
                if (event.button !== 0) return;
                if ((event.target as HTMLElement).closest('button, input')) return;
                dragRef.current = { id: tab.id, startX: event.clientX, active: false };
                (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
              }}
              onPointerMove={(event) => {
                const drag = dragRef.current;
                if (!drag || drag.id !== tab.id) return;
                if (!drag.active && Math.abs(event.clientX - drag.startX) < 5) return;
                drag.active = true;
                setDraggingId(tab.id);
                setDropIndex(indexFromX(event.clientX, tab.id));
              }}
              onPointerUp={() => endDrag(true)}
              onPointerCancel={() => endDrag(false)}
              onClick={() => props.onSelect(tab.id)}
              onDoubleClick={() => {
                setRenamingId(tab.id);
                setRenameValue(tab.title);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') props.onSelect(tab.id);
                if (event.key === 'F2') {
                  setRenamingId(tab.id);
                  setRenameValue(tab.title);
                }
              }}
            >
              {tab.pinned && (
                <span className="noto-tab-pin" aria-hidden="true">
                  &#128204;
                </span>
              )}
              {isRenaming ? (
                <input
                  className="noto-tab-rename"
                  value={renameValue}
                  autoFocus
                  onChange={(event) => setRenameValue(event.target.value)}
                  onBlur={() => {
                    props.onRename(tab.id, renameValue);
                    setRenamingId(null);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      props.onRename(tab.id, renameValue);
                      setRenamingId(null);
                    } else if (event.key === 'Escape') {
                      setRenamingId(null);
                    }
                  }}
                />
              ) : (
                <span className="noto-tab-title">{tab.title || t('doc.untitled')}</span>
              )}
              {tab.dirty && <span className="noto-tab-dirty" aria-label="unsaved" />}
              <button
                type="button"
                className="noto-tab-close"
                aria-label={`${t('action.closeTab')}: ${tab.title}`}
                onClick={(event) => {
                  event.stopPropagation();
                  props.onClose(tab.id);
                }}
              >
                &#215;
              </button>
            </div>
          );
        })}
      </div>
      <div className="noto-tabbar-actions">
        <button type="button" className="noto-tab-new" onClick={props.onNew} aria-label={t('action.newDocument')}>
          +
        </button>
        <button
          type="button"
          className="noto-tab-list-button"
          aria-label={t('action.tabList')}
          aria-expanded={listOpen}
          onClick={() => setListOpen((open) => !open)}
        >
          &#9662;
        </button>
      </div>

      {listOpen && (
        <div className="noto-tab-list" role="dialog" aria-label={t('action.tabList')}>
          <div className="noto-tab-list-head">
            <strong>
              {t('action.tabList')} ({tabs.length})
            </strong>
          </div>
          <ul className="noto-tab-list-rows">
            {tabs.map((tab) => (
              <li key={tab.id}>
                <button
                  type="button"
                  className="noto-tab-list-row"
                  onClick={() => {
                    setListOpen(false);
                    props.onSelect(tab.id);
                  }}
                >
                  <span className={tab.id === activeTabId ? 'is-current' : ''}>{tab.title || t('doc.untitled')}</span>
                </button>
                <button
                  type="button"
                  className="noto-tab-list-action"
                  aria-label={tab.pinned ? t('action.unpin') : t('action.pin')}
                  onClick={() => props.onTogglePin(tab.id)}
                >
                  {tab.pinned ? '★' : '☆'}
                </button>
                <button
                  type="button"
                  className="noto-tab-list-action"
                  aria-label={`${t('action.closeTab')}: ${tab.title}`}
                  onClick={() => props.onClose(tab.id)}
                >
                  &#215;
                </button>
              </li>
            ))}
          </ul>
          <div className="noto-tab-list-foot">
            <button
              type="button"
              className="noto-tab-list-command"
              disabled={!activeTabId}
              onClick={() => {
                if (!activeTabId) return;
                setListOpen(false);
                props.onTogglePin(activeTabId);
              }}
            >
              {tabs.find((tab) => tab.id === activeTabId)?.pinned ? t('action.unpin') : t('action.pin')}
            </button>
            <button
              type="button"
              className="noto-tab-list-command"
              disabled={!activeTabId || tabs.length < 2}
              onClick={() => {
                if (!activeTabId) return;
                setListOpen(false);
                props.onCloseOthers(activeTabId);
              }}
            >
              {t('action.closeOthers')}
            </button>
            <button
              type="button"
              className="noto-tab-list-command"
              disabled={!activeTabId}
              onClick={() => {
                if (!activeTabId) return;
                setListOpen(false);
                props.onCloseToRight(activeTabId);
              }}
            >
              {t('action.closeToRight')}
            </button>
            <button
              type="button"
              className="noto-tab-list-command"
              disabled={!activeTabId}
              onClick={() => {
                if (!activeTabId) return;
                setListOpen(false);
                props.onDuplicate(activeTabId);
              }}
            >
              {t('action.duplicate')}
            </button>
            <button
              type="button"
              className="noto-tab-list-command"
              disabled={!props.canReopen}
              onClick={() => {
                setListOpen(false);
                props.onReopen();
              }}
            >
              {t('action.reopenClosed')}
            </button>
          </div>
        </div>
      )}
      <span className="noto-visually-hidden" aria-live="polite">
        {pinnedCount > 0 ? `${pinnedCount} ${t('action.pinned')}` : ''}
      </span>
    </div>
  );
}
