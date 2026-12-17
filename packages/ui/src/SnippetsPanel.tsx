import { useState } from 'react';
import type { Translator } from '@noto/i18n';
import type { Snippet } from '@noto/core';

export interface SnippetsPanelProps {
  t: Translator;
  snippets: Snippet[];
  languages: string[];
  query: string;
  onQueryChange: (value: string) => void;
  onCopy: (snippet: Snippet) => void;
  onOpen: (snippet: Snippet) => void;
  onClose: () => void;
}

/**
 * Every code block the notes hold, with the language and the tags its fence
 * named. The panel only lists and copies; the note itself stays the place a
 * snippet is written and edited.
 */
export function SnippetsPanel(props: SnippetsPanelProps) {
  const { t } = props;
  const [copied, setCopied] = useState<string | null>(null);

  return (
    <aside className="noto-appearance noto-snippets" role="dialog" aria-label={t('snippets.title')}>
      <header className="noto-appearance-head">
        <h2>{t('snippets.title')}</h2>
        <button type="button" className="noto-appearance-close" onClick={props.onClose} aria-label={t('action.close')}>
          &#215;
        </button>
      </header>
      <div className="noto-appearance-body">
        <input
          className="noto-snippets-search"
          value={props.query}
          placeholder={t('snippets.search')}
          aria-label={t('snippets.search')}
          onChange={(event) => props.onQueryChange(event.target.value)}
        />
        {props.languages.length > 0 && (
          <div className="noto-snippets-languages">
            {props.languages.map((language) => (
              <button
                key={language}
                type="button"
                className={`noto-snippets-language${props.query === language ? ' is-on' : ''}`}
                onClick={() => props.onQueryChange(props.query === language ? '' : language)}
              >
                {language}
              </button>
            ))}
          </div>
        )}
        {props.snippets.length === 0 ? (
          <p className="noto-attachments-empty">{t('snippets.empty')}</p>
        ) : (
          <ul className="noto-snippets-list">
            {props.snippets.map((snippet) => {
              const key = `${snippet.noteId}:${snippet.offset}`;
              return (
                <li key={key} className="noto-snippets-row" data-language={snippet.language || 'text'}>
                  <div className="noto-snippets-head">
                    <span className="noto-snippets-lang">{snippet.language || t('snippets.plain')}</span>
                    {snippet.tags.map((tag) => (
                      <span key={tag} className="noto-snippets-tag">
                        #{tag}
                      </span>
                    ))}
                    <button
                      type="button"
                      className="noto-snippets-copy"
                      onClick={() => {
                        props.onCopy(snippet);
                        setCopied(key);
                        window.setTimeout(() => setCopied((current) => (current === key ? null : current)), 1600);
                      }}
                    >
                      {copied === key ? t('snippets.copied') : t('snippets.copy')}
                    </button>
                  </div>
                  <pre className="noto-snippets-code" onClick={() => props.onOpen(snippet)}>
                    {snippet.code.split('\n').slice(0, 4).join('\n')}
                  </pre>
                  <span className="noto-snippets-note">{snippet.noteTitle || t('doc.untitled')}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
}
