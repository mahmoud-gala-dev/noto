import { useEffect, useRef, useState } from 'react';
import type { Translator } from '@noto/i18n';
import type { SearchSnippet } from '@noto/core';

export interface SearchRow {
  key: string;
  noteId: string;
  title: string;
  /** Which hit of the note this row is, counting from zero. */
  index: number;
  /** How many hits the note holds. */
  total: number;
  titleMatch: boolean;
  snippet: SearchSnippet | null;
  /** 'file' when the hit is inside an uploaded file rather than a note. */
  kind?: 'note' | 'file';
  /** The file's own name, shown above the note it belongs to. */
  file?: string;
  /** The file the hit is in, when it is in one. */
  fileId?: string;
}

export interface SearchPanelProps {
  t: Translator;
  query: string;
  onQueryChange: (value: string) => void;
  rows: SearchRow[];
  hits: number;
  notes: number;
  busy: boolean;
  onPick: (row: SearchRow) => void;
  /** The searches kept from before, and what to do with one. */
  saved: string[];
  onSave: () => void;
  onPickSaved: (query: string) => void;
  onRemoveSaved: (query: string) => void;
  onClose: () => void;
}

/**
 * One search over every note. The panel owns the typing, the keyboard and the
 * result list; it never reads a document, so it stays a view of what the app
 * found and can be tested without a store.
 */
export function SearchPanel(props: SearchPanelProps) {
  const { t } = props;
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  useEffect(() => {
    setActive(0);
  }, [props.query]);

  const rows = props.rows;
  const pick = (index: number) => {
    const row = rows[index];
    if (row) props.onPick(row);
  };

  return (
    <div className="noto-search-backdrop" role="presentation" onMouseDown={() => props.onClose()}>
      <div
        className="noto-search"
        role="dialog"
        aria-modal="true"
        aria-label={t('search.title')}
        onMouseDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            props.onClose();
          } else if (event.key === 'ArrowDown') {
            event.preventDefault();
            setActive((index) => (rows.length === 0 ? 0 : (index + 1) % rows.length));
          } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            setActive((index) => (rows.length === 0 ? 0 : (index - 1 + rows.length) % rows.length));
          } else if (event.key === 'Enter') {
            event.preventDefault();
            pick(active);
          }
        }}
      >
        <div className="noto-search-field">
          <span className="noto-search-icon" aria-hidden="true">
            &#9906;
          </span>
          <input
            ref={inputRef}
            className="noto-search-input"
            value={props.query}
            placeholder={t('search.placeholder')}
            aria-label={t('search.placeholder')}
            onChange={(event) => props.onQueryChange(event.target.value)}
          />
          <button
            type="button"
            className="noto-search-save"
            onClick={props.onSave}
            disabled={props.query.trim().length === 0 || props.saved.includes(props.query.trim())}
            title={t('search.save')}
            aria-label={t('search.save')}
          >
            &#9734;
          </button>
          <button type="button" className="noto-search-close" onClick={props.onClose} aria-label={t('action.close')}>
            &#215;
          </button>
        </div>
        {props.saved.length > 0 && (
          <div className="noto-search-saved" aria-label={t('search.saved')}>
            {props.saved.map((query) => (
              <span key={query} className="noto-search-chip">
                <button type="button" className="noto-search-chip-text" onClick={() => props.onPickSaved(query)}>
                  {query}
                </button>
                <button
                  type="button"
                  className="noto-search-chip-remove"
                  onClick={() => props.onRemoveSaved(query)}
                  aria-label={t('search.forget')}
                >
                  &#215;
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="noto-search-summary" aria-live="polite">
          {props.busy
            ? t('search.busy')
            : props.query.trim().length === 0
              ? t('search.hint')
              : props.hits === 0
                ? t('search.none')
                : t('search.summary', { hits: props.hits, notes: props.notes })}
        </div>
        {rows.length > 0 && (
          <div className="noto-search-results" role="listbox" aria-label={t('search.results')}>
            {rows.map((row, index) => (
              <button
                key={row.key}
                type="button"
                role="option"
                aria-selected={index === active}
                className={`noto-search-row${index === active ? ' is-active' : ''}`}
                onMouseEnter={() => setActive(index)}
                onClick={() => pick(index)}
              >
                <span className="noto-search-row-head">
                  <span className="noto-search-note">
                    {row.kind === 'file' && <span className="noto-search-file-badge">{t('search.inFile')}</span>}
                    {row.kind === 'file' ? row.file : row.title || t('doc.untitled')}
                  </span>
                  {row.titleMatch ? (
                    <span className="noto-search-badge">{t('search.inTitle')}</span>
                  ) : (
                    <span className="noto-search-count">
                      {t('search.hitOf', { index: row.index + 1, total: row.total })}
                    </span>
                  )}
                </span>
                {row.kind === 'file' && (
                  <span className="noto-search-file-note">{row.title || t('doc.untitled')}</span>
                )}
                {row.snippet && (
                  <span className="noto-search-snippet">
                    {row.snippet.cutStart ? '…' : ''}
                    {row.snippet.before}
                    <mark>{row.snippet.match}</mark>
                    {row.snippet.after}
                    {row.snippet.cutEnd ? '…' : ''}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
