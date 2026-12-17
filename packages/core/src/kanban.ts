/**
 * The checkboxes of a note as three columns.
 *
 * A checklist already says what is open and what is done; the one mark it has
 * no room for is "started". So a box holding a slash is doing, and this module
 * reads and rewrites that one character. Nothing else about the line moves.
 */

export type TaskState = 'open' | 'doing' | 'done';

export interface KanbanCard {
  state: TaskState;
  /** The item's own text, without the box or the bullet. */
  text: string;
  /** Which line of the note the card sits on, counting from one. */
  line: number;
  /** Where the character between the brackets is, so it can be rewritten. */
  markOffset: number;
}

const CARD_LINE = /^(\s*)([-*+])\s+\[([ xX/])\]\s?(.*)$/;

const stateOf = (mark: string): TaskState => (mark === '/' ? 'doing' : mark === ' ' ? 'open' : 'done');

const markOf = (state: TaskState): string => (state === 'doing' ? '/' : state === 'done' ? 'x' : ' ');

/** Every checkbox in the note, with the state its own mark says. */
export function kanbanCards(text: string): KanbanCard[] {
  const cards: KanbanCard[] = [];
  let offset = 0;
  let fenced = false;
  let lineNumber = 0;
  for (const line of text.split('\n')) {
    lineNumber += 1;
    if (/^\s*(```|~~~)/.test(line)) {
      fenced = !fenced;
      offset += line.length + 1;
      continue;
    }
    if (!fenced) {
      const match = CARD_LINE.exec(line);
      if (match) {
        const item = (match[4] ?? '').trim();
        if (item.length > 0) {
          const bracket = line.indexOf('[', match[1].length + match[2].length);
          cards.push({
            state: stateOf(match[3] ?? ' '),
            text: item,
            line: lineNumber,
            markOffset: offset + bracket + 1,
          });
        }
      }
    }
    offset += line.length + 1;
  }
  return cards;
}

/** The note with one card's mark changed, and nothing else touched. */
export function setCardState(text: string, card: KanbanCard, state: TaskState): string {
  const mark = markOf(state);
  return `${text.slice(0, card.markOffset)}${mark}${text.slice(card.markOffset + 1)}`;
}

/** The column a card moves to when it is clicked: open, then doing, then done. */
export function nextState(state: TaskState): TaskState {
  return state === 'open' ? 'doing' : state === 'doing' ? 'done' : 'open';
}

/** The cards of one column, in the order the note lists them. */
export function columnCards(cards: readonly KanbanCard[], state: TaskState): KanbanCard[] {
  return cards.filter((card) => card.state === state);
}
