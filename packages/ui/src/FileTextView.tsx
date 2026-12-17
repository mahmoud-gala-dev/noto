import { useEffect, useMemo, useRef } from 'react';
import type { Translator } from '@noto/i18n';
import { findMatches, type SearchMatch } from '@noto/core';

export interface FileTextViewProps {
  t: Translator;
  filename: string;
  /** The note the file was uploaded to. */
  noteTitle: string;
  text: string;
  query: string;
  /** Which hit to land on. */
  index: number;
  onOpenFile: () => void;
  onClose: () => void;
}

/**
 * The text read out of a file, with the hit marked. A PDF is not drawn here:
 * the words that were recognised are, which is what the search matched and what
 * can be highlighted exactly.
 */
export function FileTextView(props: FileTextViewProps) {
  const { t } = props;
  const hitRef = useRef<HTMLElement | null>(null);
  const matches = useMemo<SearchMatch[]>(() => findMatches(props.text, props.query), [props.text, props.query]);
  useEffect(() => {
    hitRef.current?.scrollIntoView({ block: 'center' });
  }, [props.index, props.text]);

  const parts: { text: string; hit: boolean; hitIndex: number }[] = [];
  let cursor = 0;
  matches.forEach((match, hitIndex) => {
    if (match.start > cursor) parts.push({ text: props.text.slice(cursor, match.start), hit: false, hitIndex: -1 });
    parts.push({ text: props.text.slice(match.start, match.end), hit: true, hitIndex });
    cursor = match.end;
  });
  if (cursor < props.text.length) parts.push({ text: props.text.slice(cursor), hit: false, hitIndex: -1 });
  const activeHit = Math.min(props.index, Math.max(0, matches.length - 1));

  return (
    <div className="noto-file-text-backdrop" role="presentation" onMouseDown={props.onClose}>
      <div
        className="noto-file-text"
        role="dialog"
        aria-modal="true"
        aria-label={props.filename}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="noto-file-text-head">
          <div>
            <h2 className="noto-file-text-name">{props.filename}</h2>
            <p className="noto-file-text-note" dir="auto">
              {props.noteTitle} · {t('search.fileHits', { count: matches.length })}
            </p>
          </div>
          <div className="noto-file-text-actions">
            <button type="button" className="noto-ghost" onClick={props.onOpenFile}>
              {t('attachments.open')}
            </button>
            <button type="button" className="noto-search-close" onClick={props.onClose} aria-label={t('action.close')}>
              &#215;
            </button>
          </div>
        </header>
        <div className="noto-file-text-body" dir="auto">
          {parts.map((part, index) =>
            part.hit ? (
              <mark
                key={index}
                ref={part.hitIndex === activeHit ? hitRef : undefined}
                className="noto-search-hit"
              >
                {part.text}
              </mark>
            ) : (
              <span key={index}>{part.text}</span>
            ),
          )}
        </div>
      </div>
    </div>
  );
}
