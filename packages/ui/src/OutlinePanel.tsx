import type { Translator } from '@noto/i18n';
import type { OutlineHeading } from '@noto/core';

export interface OutlinePanelProps {
  t: Translator;
  headings: OutlineHeading[];
  /** The heading the caret is under, when there is one. */
  currentIndex: number | null;
  onPick: (heading: OutlineHeading) => void;
  onClose: () => void;
}

/**
 * The note's headings, as a list you can jump from. It draws only what the
 * markdown already says, so a note without headings says so plainly.
 */
export function OutlinePanel(props: OutlinePanelProps) {
  const { t } = props;
  return (
    <aside className="noto-appearance noto-outline" role="dialog" aria-label={t('outline.title')}>
      <header className="noto-appearance-head">
        <h2>{t('outline.title')}</h2>
        <button type="button" className="noto-appearance-close" onClick={props.onClose} aria-label={t('action.close')}>
          &#215;
        </button>
      </header>
      <div className="noto-appearance-body">
        {props.headings.length === 0 ? (
          <p className="noto-attachments-empty">{t('outline.empty')}</p>
        ) : (
          <ul className="noto-outline-list">
            {props.headings.map((heading) => (
              <li key={`${heading.offset}:${heading.index}`} className="noto-outline-row">
                <button
                  type="button"
                  className={`noto-outline-item${props.currentIndex === heading.index ? ' is-current' : ''}`}
                  style={{ paddingInlineStart: `${(heading.level - 1) * 12 + 8}px` }}
                  data-level={heading.level}
                  data-outline-index={heading.index}
                  onClick={() => props.onPick(heading)}
                >
                  {heading.text}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}
