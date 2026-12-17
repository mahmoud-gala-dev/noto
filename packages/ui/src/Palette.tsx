import { useEffect, useRef, useState } from 'react';
import type { Translator } from '@noto/i18n';

export interface PaletteItem {
  id: string;
  label: string;
  /** A short line under the label: what the item does, or where it is. */
  hint?: string;
  group: string;
  run: () => void;
}

export interface PaletteProps {
  t: Translator;
  query: string;
  onQueryChange: (value: string) => void;
  items: PaletteItem[];
  onPick: (item: PaletteItem) => void;
  onClose: () => void;
}

/**
 * One list over every note and every action, filtered as you type. The panel
 * owns the typing and the keyboard; it never runs anything itself, so it stays
 * a view over what the app can do.
 */
export function Palette(props: PaletteProps) {
  const { t } = props;
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    setActive(0);
  }, [props.query]);

  const items = props.items;
  const pick = (index: number) => {
    const item = items[index];
    if (item) props.onPick(item);
  };

  let lastGroup = '';

  return (
    <div className="noto-search-backdrop" role="presentation" onMouseDown={() => props.onClose()}>
      <div
        className="noto-search noto-palette"
        role="dialog"
        aria-modal="true"
        aria-label={t('palette.title')}
        onMouseDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            props.onClose();
          } else if (event.key === 'ArrowDown') {
            event.preventDefault();
            setActive((index) => (items.length === 0 ? 0 : (index + 1) % items.length));
          } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            setActive((index) => (items.length === 0 ? 0 : (index - 1 + items.length) % items.length));
          } else if (event.key === 'Enter') {
            event.preventDefault();
            pick(active);
          }
        }}
      >
        <div className="noto-search-field">
          <span className="noto-search-icon" aria-hidden="true">
            &#8984;
          </span>
          <input
            ref={inputRef}
            className="noto-search-input noto-palette-input"
            value={props.query}
            placeholder={t('palette.placeholder')}
            aria-label={t('palette.placeholder')}
            onChange={(event) => props.onQueryChange(event.target.value)}
          />
          <button type="button" className="noto-search-close" onClick={props.onClose} aria-label={t('action.close')}>
            &#215;
          </button>
        </div>
        <div className="noto-search-summary" aria-live="polite">
          {items.length === 0 ? t('palette.none') : t('palette.count', { count: items.length })}
        </div>
        {items.length > 0 && (
          <div className="noto-search-results noto-palette-results" role="listbox" aria-label={t('palette.title')}>
            {items.map((item, index) => {
              const heading = item.group !== lastGroup ? item.group : '';
              lastGroup = item.group;
              return (
                <div key={item.id}>
                  {heading && <div className="noto-palette-group">{heading}</div>}
                  <button
                    type="button"
                    role="option"
                    aria-selected={index === active}
                    className={`noto-search-row noto-palette-row${index === active ? ' is-active' : ''}`}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => pick(index)}
                  >
                    <span className="noto-search-row-head">
                      <span className="noto-search-note">{item.label}</span>
                    </span>
                    {item.hint && <span className="noto-search-file-note">{item.hint}</span>}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
