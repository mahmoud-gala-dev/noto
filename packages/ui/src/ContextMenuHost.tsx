import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ResolvedMenuItem } from '@noto/core';
import type { Translator } from '@noto/i18n';

export interface ContextMenuState {
  x: number;
  y: number;
  items: ResolvedMenuItem[];
  onSelect: (id: string) => void;
}

/**
 * One renderer for every right-click menu in the app. Keyboard navigation,
 * Escape, viewport flipping and one level of submenu live here, so no menu
 * implementation repeats them.
 */
export function ContextMenuHost({
  state,
  t,
  onClose,
}: {
  state: ContextMenuState | null;
  t: Translator;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [activeIndex, setActiveIndex] = useState(-1);
  const [openSubmenu, setOpenSubmenu] = useState<string | null>(null);

  useLayoutEffect(() => {
    if (!state) return;
    const element = ref.current;
    const width = element?.offsetWidth ?? 220;
    const height = element?.offsetHeight ?? 200;
    const x = Math.min(state.x, window.innerWidth - width - 8);
    const y = Math.min(state.y, window.innerHeight - height - 8);
    setPosition({ x: Math.max(8, x), y: Math.max(8, y) });
    setActiveIndex(-1);
    setOpenSubmenu(null);
  }, [state]);

  useEffect(() => {
    if (!state) return;
    const onPointerDown = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) onClose();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [state, onClose]);

  useEffect(() => {
    if (!state) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const items = state.items.filter((item) => !item.disabled);
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveIndex((index) => (items.length === 0 ? -1 : (index + 1) % items.length));
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex((index) => (index - 1 + items.length) % items.length);
      } else if (event.key === 'Enter') {
        const item = items[activeIndex];
        if (!item) return;
        event.preventDefault();
        if (item.children.length > 0) setOpenSubmenu(item.id);
        else {
          state.onSelect(item.id);
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [state, activeIndex, onClose]);

  if (!state) return null;
  const enabled = state.items.filter((item) => !item.disabled);

  return (
    <div
      className="noto-context-menu"
      role="menu"
      ref={ref}
      style={{ left: position.x, top: position.y }}
      onContextMenu={(event) => event.preventDefault()}
    >
      {state.items.map((item) => {
        const index = enabled.findIndex((candidate) => candidate.id === item.id);
        const isActive = index !== -1 && index === activeIndex;
        return (
          <div key={item.id} className="noto-context-menu-item-wrap">
            <button
              type="button"
              role="menuitem"
              className={['noto-context-menu-item', isActive ? 'is-active' : '', item.danger ? 'is-danger' : '']
                .filter(Boolean)
                .join(' ')}
              disabled={item.disabled}
              title={item.disabledReason ?? undefined}
              aria-haspopup={item.children.length > 0}
              onClick={() => {
                if (item.children.length > 0) {
                  setOpenSubmenu(openSubmenu === item.id ? null : item.id);
                  return;
                }
                state.onSelect(item.id);
                onClose();
              }}
            >
              <span className="noto-context-menu-title">{t(item.titleKey)}</span>
              {item.shortcut && <span className="noto-context-menu-shortcut">{item.shortcut}</span>}
              {item.children.length > 0 && <span className="noto-context-menu-arrow">&#9656;</span>}
            </button>
            {openSubmenu === item.id && item.children.length > 0 && (
              <div className="noto-context-submenu" role="menu">
                {item.children.map((child) => (
                  <button
                    key={child.id}
                    type="button"
                    role="menuitem"
                    className="noto-context-menu-item"
                    disabled={child.disabled}
                    onClick={() => {
                      state.onSelect(child.id);
                      onClose();
                    }}
                  >
                    <span className="noto-context-menu-title">{t(child.titleKey)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
