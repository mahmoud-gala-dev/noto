import { useCallback, useEffect, useRef, useState } from 'react';
import { ensureContrast, groupColor, groupTabs } from '@noto/core';
import type { Direction, Translator } from '@noto/i18n';

export interface TabView {
  id: string;
  title: string;
  dirty: boolean;
  pinned: boolean;
  groupId: string | null;
  position: string;
}

export interface GroupView {
  id: string;
  name: string;
  colorHex: string;
  colorToken: string;
  icon: string | null;
  collapsed: boolean;
  pinned: boolean;
  position: string;
}

export interface TabStripProps {
  tabs: TabView[];
  groups: GroupView[];
  activeTabId: string | null;
  dir: Direction;
  theme: 'light' | 'dark';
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
  onCreateGroup: () => void;
  onRenameGroup: (id: string, name: string) => void;
  onSetGroupColor: (id: string, token: string) => void;
  onSetGroupIcon: (id: string, icon: string) => void;
  onToggleGroupCollapsed: (id: string) => void;
  onToggleGroupPinned: (id: string) => void;
  onDeleteGroup: (id: string) => void;
  onMoveTabToGroup: (tabId: string, groupId: string | null) => void;
  onContextMenu: (tabId: string, x: number, y: number) => void;
  onGroupContextMenu: (groupId: string, x: number, y: number) => void;
  renameRequestId: string | null;
}

interface DragState {
  id: string;
  startX: number;
  x: number;
  y: number;
  active: boolean;
}

const ICONS = ['folder', 'briefcase', 'book', 'flask', 'bug', 'rocket', 'star', 'heart', 'code', 'pen', 'globe', 'archive'];
const TOKENS = ['blue', 'purple', 'green', 'red', 'orange', 'pink', 'teal', 'yellow', 'gray'];

/**
 * The tab strip. Reordering is pointer based rather than HTML5 drag and drop,
 * because pointer events give an exact insertion index, work the same in RTL,
 * and are scriptable in the end-to-end tests. Dropping a tab on a group header
 * moves it into that group.
 */
export function TabStrip(props: TabStripProps) {
  const { tabs, groups, activeTabId, dir, t, theme } = props;
  const stripRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const [dropGroupId, setDropGroupId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renamingGroupId, setRenamingGroupId] = useState<string | null>(null);
  const [groupNameValue, setGroupNameValue] = useState('');
  const [listOpen, setListOpen] = useState(false);

  const buckets = groupTabs(tabs, groups);
  const activeTab = tabs.find((tab) => tab.id === activeTabId) ?? null;
  const activeGroup = activeTab?.groupId ? groups.find((group) => group.id === activeTab.groupId) ?? null : null;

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
      const target = ownIndex !== -1 && boundary > ownIndex ? boundary - 1 : boundary;
      return Math.max(0, Math.min(target, elements.length - 1));
    },
    [dir],
  );

  const endDrag = useCallback(
    (commit: boolean) => {
      const drag = dragRef.current;
      const target = dropIndex;
      const groupTarget = dropGroupId;
      dragRef.current = null;
      setDraggingId(null);
      setDropIndex(null);
      setDropGroupId(null);
      if (!commit || !drag?.active) return;
      if (groupTarget) {
        props.onMoveTabToGroup(drag.id, groupTarget);
        return;
      }
      if (target !== null) props.onReorder(drag.id, target);
    },
    [dropGroupId, dropIndex, props],
  );

  useEffect(() => {
    if (!props.renameRequestId) return;
    const tab = tabs.find((candidate) => candidate.id === props.renameRequestId);
    if (tab) {
      setRenamingId(tab.id);
      setRenameValue(tab.title);
    }
  }, [props.renameRequestId, tabs]);

  useEffect(() => {
    if (!activeTabId) return;
    const strip = stripRef.current;
    const element = strip?.querySelector<HTMLElement>(`[data-tab-id="${activeTabId}"]`);
    if (!strip || !element) return;
    const left = element.offsetLeft;
    const right = left + element.offsetWidth;
    if (left < strip.scrollLeft) strip.scrollLeft = left - 8;
    else if (right > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = right - strip.clientWidth + 8;
  }, [activeTabId, tabs.length]);

  useEffect(() => {
    if (!draggingId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') endDrag(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [draggingId, endDrag]);

  const renderTab = (tab: TabView, color: string | null) => {
    const isRenaming = renamingId === tab.id;
    return (
      <div
        key={tab.id}
        data-tab-id={tab.id}
        style={color ? { boxShadow: `inset 0 -2px 0 ${color}` } : undefined}
        className={[
          'noto-tab',
          tab.id === activeTabId ? 'is-active' : '',
          tab.id === draggingId ? 'is-dragging' : '',
          tab.pinned ? 'is-pinned' : '',
          dropIndex !== null && dropGroupId === null ? 'is-drop-target' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          if ((event.target as HTMLElement).closest('button, input')) return;
          dragRef.current = { id: tab.id, startX: event.clientX, x: event.clientX, y: event.clientY, active: false };
          (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const drag = dragRef.current;
          if (!drag || drag.id !== tab.id) return;
          drag.x = event.clientX;
          drag.y = event.clientY;
          if (!drag.active && Math.abs(event.clientX - drag.startX) < 5) return;
          drag.active = true;
          setDraggingId(tab.id);
          const overGroup = document
            .elementFromPoint(event.clientX, event.clientY)
            ?.closest<HTMLElement>('[data-group-id]');
          if (overGroup?.dataset.groupId) {
            setDropGroupId(overGroup.dataset.groupId);
            setDropIndex(null);
          } else {
            setDropGroupId(null);
            setDropIndex(indexFromX(event.clientX, tab.id));
          }
        }}
        onPointerUp={() => endDrag(true)}
        onPointerCancel={() => endDrag(false)}
        onContextMenu={(event) => {
          event.preventDefault();
          props.onContextMenu(tab.id, event.clientX, event.clientY);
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
          <button
            type="button"
            className="noto-tab-button"
            aria-current={tab.id === activeTabId ? 'page' : undefined}
            onClick={() => props.onSelect(tab.id)}
            onDoubleClick={() => {
              setRenamingId(tab.id);
              setRenameValue(tab.title);
            }}
            onKeyDown={(event) => {
              if (event.key === 'F2') {
                setRenamingId(tab.id);
                setRenameValue(tab.title);
              } else if (event.key === 'Delete') {
                event.preventDefault();
                props.onClose(tab.id);
              }
            }}
            title={`${tab.title || t('doc.untitled')} (F2 to rename, Delete to close)`}
          >
            <span className="noto-tab-title">{tab.title || t('doc.untitled')}</span>
          </button>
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
  };

  return (
    <div className="noto-tabbar-wrap">
      <div className="noto-tabbar" ref={stripRef}>
        {buckets.map((bucket) => {
          const group = bucket.group;
          if (!group) {
            return (
              <div className="noto-group-bucket" key="loose">
                <div className="noto-group-tabs" role="group" aria-label={t('tabs.documents')}>
                  {bucket.tabs.map((tab) => renderTab(tab, null))}
                </div>
              </div>
            );
          }
          const color = groupColor(group.colorToken, theme, group.colorHex);
          // The accent is picked for a stripe, so the 12px name gets a variant
          // that clears 4.5:1 against the strip behind it.
          const labelColor = ensureContrast(color, theme === 'dark' ? '#262626' : '#ececec');
          const isRenamingGroup = renamingGroupId === group.id;
          return (
            <div className="noto-group-bucket" key={group.id}>
              <div
                data-group-id={group.id}
                className={[
                  'noto-group-header',
                  dropGroupId === group.id ? 'is-drop-target' : '',
                  activeGroup?.id === group.id ? 'is-active-group' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                style={{ borderColor: color, color: labelColor }}
                onContextMenu={(event) => {
                  event.preventDefault();
                  props.onGroupContextMenu(group.id, event.clientX, event.clientY);
                }}
                onDoubleClick={() => {
                  setRenamingGroupId(group.id);
                  setGroupNameValue(group.name);
                }}
                title={group.name}
              >
                <button
                  type="button"
                  className="noto-group-collapse"
                  aria-label={group.collapsed ? t('action.expandGroup') : t('action.collapseGroup')}
                  aria-expanded={!group.collapsed}
                  onClick={() => props.onToggleGroupCollapsed(group.id)}
                >
                  {group.collapsed ? '\u25B8' : '\u25BE'}
                </button>
                <span className="noto-group-icon" aria-hidden="true">
                  {group.icon ? group.icon.slice(0, 2) : '\u25CF'}
                </span>
                {isRenamingGroup ? (
                  <input
                    className="noto-group-rename"
                    value={groupNameValue}
                    autoFocus
                    onChange={(event) => setGroupNameValue(event.target.value)}
                    onBlur={() => {
                      props.onRenameGroup(group.id, groupNameValue);
                      setRenamingGroupId(null);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        props.onRenameGroup(group.id, groupNameValue);
                        setRenamingGroupId(null);
                      } else if (event.key === 'Escape') {
                        setRenamingGroupId(null);
                      }
                    }}
                  />
                ) : (
                  <span className="noto-group-name">{group.name}</span>
                )}
                <span className="noto-group-count">{bucket.tabs.length}</span>
              </div>
              {!group.collapsed && (
                <div className="noto-group-tabs" role="group" aria-label={group.name}>
                  {bucket.tabs.map((tab) => renderTab(tab, color))}
                </div>
              )}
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
          {buckets.map((bucket) => (
            <div key={bucket.group?.id ?? 'loose'} className="noto-tab-list-group">
              {bucket.group && (
                <div
                  className="noto-tab-list-group-name"
                  style={{
                    color: ensureContrast(
                      groupColor(bucket.group.colorToken, theme, bucket.group.colorHex),
                      theme === 'dark' ? '#262626' : '#ffffff',
                    ),
                  }}
                >
                  {bucket.group.name} ({bucket.tabs.length})
                </div>
              )}
              <ul className="noto-tab-list-rows">
                {bucket.tabs.map((tab) => (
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
                      {tab.pinned ? '\u2605' : '\u2606'}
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
            </div>
          ))}
          <div className="noto-tab-list-foot">
            <button
              type="button"
              className="noto-tab-list-command"
              disabled={!activeTabId}
              onClick={() => {
                setListOpen(false);
                props.onCreateGroup();
              }}
            >
              {t('action.newGroup')}
            </button>
            {activeGroup && (
              <>
                <button
                  type="button"
                  className="noto-tab-list-command"
                  onClick={() => {
                    setListOpen(false);
                    props.onToggleGroupPinned(activeGroup.id);
                  }}
                >
                  {activeGroup.pinned ? t('action.unpinGroup') : t('action.pinGroup')}
                </button>
                <button
                  type="button"
                  className="noto-tab-list-command"
                  onClick={() => {
                    setListOpen(false);
                    props.onDeleteGroup(activeGroup.id);
                  }}
                >
                  {t('action.deleteGroup')}
                </button>
                {TOKENS.map((token) => (
                  <button
                    key={token}
                    type="button"
                    className="noto-color-swatch"
                    aria-label={`${t('action.groupColor')}: ${token}`}
                    style={{ background: groupColor(token, theme) }}
                    onClick={() => props.onSetGroupColor(activeGroup.id, token)}
                  />
                ))}
                {ICONS.slice(0, 8).map((icon) => (
                  <button
                    key={icon}
                    type="button"
                    className="noto-tab-list-command"
                    onClick={() => props.onSetGroupIcon(activeGroup.id, icon)}
                  >
                    {icon}
                  </button>
                ))}
              </>
            )}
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
    </div>
  );
}
