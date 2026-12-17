import { useEffect, useState } from 'react';
import type { Translator } from '@noto/i18n';
import { fillPrompt, promptVariables, type PromptNote } from '@noto/core';

export interface PromptsPanelProps {
  t: Translator;
  prompts: PromptNote[];
  query: string;
  onQueryChange: (value: string) => void;
  onCopy: (text: string) => void;
  onNew: () => void;
  onEdit: (prompt: PromptNote) => void;
  onClose: () => void;
}

/**
 * The prompts, each one a note that lives in its own folder. The panel fills
 * the {{variables}} and copies the result; the prompt itself stays a note, so
 * writing and editing it is the editor it already is.
 */
export function PromptsPanel(props: PromptsPanelProps) {
  const { t } = props;
  const [openId, setOpenId] = useState<string | null>(props.prompts[0]?.noteId ?? null);
  const [copied, setCopied] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});

  useEffect(() => {
    if (openId && props.prompts.some((prompt) => prompt.noteId === openId)) return;
    setOpenId(props.prompts[0]?.noteId ?? null);
  }, [openId, props.prompts]);

  const open = props.prompts.find((prompt) => prompt.noteId === openId) ?? null;
  const variables = open ? promptVariables(open.text) : [];
  const filled = open ? fillPrompt(open.text, values) : '';

  return (
    <aside className="noto-appearance noto-prompts" role="dialog" aria-label={t('prompts.title')}>
      <header className="noto-appearance-head">
        <h2>{t('prompts.title')}</h2>
        <button type="button" className="noto-appearance-close" onClick={props.onClose} aria-label={t('action.close')}>
          &#215;
        </button>
      </header>
      <div className="noto-appearance-body">
        <div className="noto-prompts-top">
          <input
            className="noto-snippets-search"
            value={props.query}
            placeholder={t('prompts.search')}
            aria-label={t('prompts.search')}
            onChange={(event) => props.onQueryChange(event.target.value)}
          />
          <button type="button" className="noto-snippets-copy" onClick={props.onNew}>
            {t('prompts.new')}
          </button>
        </div>
        {props.prompts.length === 0 ? (
          <p className="noto-attachments-empty">{t('prompts.empty')}</p>
        ) : (
          <ul className="noto-snippets-list">
            {props.prompts.map((prompt) => (
              <li key={prompt.noteId}>
                <button
                  type="button"
                  className={`noto-prompts-row${prompt.noteId === openId ? ' is-on' : ''}`}
                  onClick={() => setOpenId(prompt.noteId)}
                >
                  {prompt.title || t('doc.untitled')}
                </button>
              </li>
            ))}
          </ul>
        )}
        {open && (
          <div className="noto-prompts-editor">
            {variables.length > 0 && (
              <div className="noto-prompts-vars">
                {variables.map((name) => (
                  <label key={name} className="noto-prompts-var">
                    <span>{name}</span>
                    <input
                      value={values[name] ?? ''}
                      onChange={(event) => setValues((current) => ({ ...current, [name]: event.target.value }))}
                      placeholder={t('prompts.varPlaceholder')}
                    />
                  </label>
                ))}
              </div>
            )}
            <pre className="noto-prompts-text">{filled}</pre>
            <div className="noto-prompts-actions">
              <button
                type="button"
                className="noto-primary"
                onClick={() => {
                  props.onCopy(filled);
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1600);
                }}
              >
                {copied ? t('snippets.copied') : t('prompts.copy')}
              </button>
              <button type="button" className="noto-ghost" onClick={() => props.onEdit(open)}>
                {t('prompts.edit')}
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
