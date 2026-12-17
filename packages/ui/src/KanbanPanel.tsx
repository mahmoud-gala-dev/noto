import type { Translator } from '@noto/i18n';
import { columnCards, type KanbanCard, type TaskState } from '@noto/core';

export interface KanbanPanelProps {
  t: Translator;
  cards: KanbanCard[];
  /** Which note the cards belong to, so the panel can say whose they are. */
  noteTitle: string;
  onMove: (card: KanbanCard, state: TaskState) => void;
  onClose: () => void;
}

const COLUMNS: TaskState[] = ['open', 'doing', 'done'];

/**
 * The note's checkboxes as three columns. A click moves a card on to the next
 * column; the note itself is what changes, so the list and the board never
 * disagree.
 */
export function KanbanPanel(props: KanbanPanelProps) {
  const { t } = props;
  const label: Record<TaskState, string> = {
    open: t('kanban.open'),
    doing: t('kanban.doing'),
    done: t('kanban.done'),
  };
  return (
    <aside className="noto-appearance noto-kanban" role="dialog" aria-label={t('kanban.title')}>
      <header className="noto-appearance-head">
        <h2>{t('kanban.title')}</h2>
        <button type="button" className="noto-appearance-close" onClick={props.onClose} aria-label={t('action.close')}>
          &#215;
        </button>
      </header>
      <div className="noto-appearance-body">
        <p className="noto-attachments-empty noto-kanban-note">{props.noteTitle}</p>
        {props.cards.length === 0 ? (
          <p className="noto-attachments-empty">{t('kanban.empty')}</p>
        ) : (
          <div className="noto-kanban-board">
            {COLUMNS.map((state) => {
              const cards = columnCards(props.cards, state);
              return (
                <div key={state} className="noto-kanban-column" data-state={state}>
                  <div className="noto-kanban-head">
                    <span>{label[state]}</span>
                    <span className="noto-kanban-count">{cards.length}</span>
                  </div>
                  {cards.map((card) => (
                    <button
                      key={`${card.line}:${card.markOffset}`}
                      type="button"
                      className="noto-kanban-card"
                      title={t('kanban.move')}
                      onClick={() => props.onMove(card, state === 'open' ? 'doing' : state === 'doing' ? 'done' : 'open')}
                    >
                      {card.text}
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}
