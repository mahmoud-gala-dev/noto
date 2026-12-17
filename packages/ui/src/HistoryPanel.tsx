import type { Translator } from '@noto/i18n';
import type { Snapshot } from '../../../apps/web/src/snapshots';

export interface HistoryPanelProps {
  t: Translator;
  locale: 'ar' | 'en';
  snapshots: Snapshot[];
  /** The text on screen now, so the panel can say how it differs from a version. */
  current: string;
  onRestore: (snapshot: Snapshot) => void;
  onCopy: (snapshot: Snapshot) => void;
  onClose: () => void;
}

const when = (at: number, locale: 'ar' | 'en'): string =>
  new Date(at).toLocaleString(locale === 'ar' ? 'ar-EG' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

/**
 * The versions of the note that is open, newest first. Restoring writes the
 * version into the note itself, so a restore is an ordinary edit that can be
 * undone and is saved like anything else.
 */
export function HistoryPanel(props: HistoryPanelProps) {
  const { t } = props;
  return (
    <aside className="noto-appearance noto-history" role="dialog" aria-label={t('history.title')}>
      <header className="noto-appearance-head">
        <h2>{t('history.title')}</h2>
        <button type="button" className="noto-appearance-close" onClick={props.onClose} aria-label={t('action.close')}>
          &#215;
        </button>
      </header>
      <div className="noto-appearance-body">
        {props.snapshots.length === 0 ? (
          <p className="noto-attachments-empty">{t('history.empty')}</p>
        ) : (
          <ul className="noto-history-list">
            {props.snapshots.map((snapshot) => {
              const same = snapshot.text === props.current;
              const preview = snapshot.text.replace(/\s+/g, ' ').trim().slice(0, 90);
              return (
                <li key={snapshot.at} className="noto-history-row">
                  <div className="noto-history-head">
                    <span className="noto-history-when">{when(snapshot.at, props.locale)}</span>
                    <span className="noto-history-size">
                      {t('history.chars', { count: snapshot.text.length })}
                    </span>
                  </div>
                  <p className="noto-history-preview">{preview.length > 0 ? preview : t('history.blank')}</p>
                  <div className="noto-history-actions">
                    <button
                      type="button"
                      className="noto-history-restore"
                      disabled={same}
                      onClick={() => props.onRestore(snapshot)}
                    >
                      {same ? t('history.isCurrent') : t('history.restore')}
                    </button>
                    <button type="button" className="noto-ghost" onClick={() => props.onCopy(snapshot)}>
                      {t('snippets.copy')}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
}
