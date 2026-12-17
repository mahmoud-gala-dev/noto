import type { Translator } from '@noto/i18n';
import type { DailyNote } from '@noto/core';

export interface TimelinePanelProps {
  t: Translator;
  /** The days, newest first. */
  days: DailyNote[];
  today: string;
  onOpen: (note: DailyNote) => void;
  onOpenToday: () => void;
  onClose: () => void;
}

/**
 * The days in a line, newest at the top. Each row is the note that holds that
 * day, so the timeline never keeps a copy of anything: it links.
 */
export function TimelinePanel(props: TimelinePanelProps) {
  const { t } = props;
  return (
    <aside className="noto-appearance noto-timeline" role="dialog" aria-label={t('timeline.title')}>
      <header className="noto-appearance-head">
        <h2>{t('timeline.title')}</h2>
        <button type="button" className="noto-appearance-close" onClick={props.onClose} aria-label={t('action.close')}>
          &#215;
        </button>
      </header>
      <div className="noto-appearance-body">
        <button type="button" className="noto-primary noto-timeline-today" onClick={props.onOpenToday}>
          {t('timeline.openToday')}
        </button>
        {props.days.length === 0 ? (
          <p className="noto-attachments-empty">{t('timeline.empty')}</p>
        ) : (
          <ol className="noto-timeline-list">
            {props.days.map((note) => (
              <li key={note.id} className="noto-timeline-row" data-today={note.date === props.today ? '1' : '0'}>
                <button type="button" className="noto-timeline-day" onClick={() => props.onOpen(note)}>
                  <span className="noto-timeline-date">{note.date ?? ''}</span>
                  <span className="noto-timeline-title">{note.title}</span>
                </button>
              </li>
            ))}
          </ol>
        )}
      </div>
    </aside>
  );
}
