/**
 * Markdown task items as text.
 *
 * A checklist is the list syntax everyone already writes: `- [ ] call`,
 * `- [x] done`, and `- [/] started`, which the board uses for its middle
 * column. The plain editor draws those lines as checkboxes, and a tick is
 * an edit of the one character between the brackets, so the mark is in the
 * document itself: it survives a reload, a sync and a trip through the rich
 * view without a second place to keep it.
 */

export interface TaskLine {
  /** Offset of the first character of the line. */
  start: number;
  /** Offset just past the last character of the line. */
  end: number;
  /** Offset of the character between the brackets: a space or an x. */
  markOffset: number;
  /** Offset where the item's own text starts. */
  textOffset: number;
  checked: boolean;
  text: string;
  /** The indent and the bullet, kept so a new item continues the list. */
  indent: string;
  marker: string;
}

const TASK_LINE = /^(\s*)([-*+])\s+\[([ xX/])\]\s?/;

/** Every task item in the text, in document order. Fenced code is skipped. */
export function findTaskLines(text: string): TaskLine[] {
  const lines: TaskLine[] = [];
  let start = 0;
  let fenced = false;
  let index = 0;

  const read = (from: number, to: number) => {
    const body = text.slice(from, to);
    if (/^\s*(```|~~~)/.test(body)) {
      fenced = !fenced;
      return;
    }
    if (fenced) return;
    const match = TASK_LINE.exec(body);
    if (!match) return;
    const prefix = match[0];
    const bracket = prefix.lastIndexOf('[');
    lines.push({
      start: from,
      end: to,
      markOffset: from + bracket + 1,
      textOffset: from + prefix.length,
      checked: (match[3] ?? ' ').toLowerCase() === 'x',
      text: body.slice(prefix.length),
      indent: match[1] ?? '',
      marker: match[2] ?? '-',
    });
  };

  for (index = 0; index <= text.length; index += 1) {
    if (index === text.length || text[index] === '\n') {
      read(start, index);
      start = index + 1;
    }
  }

  return lines;
}

/** The same text with one item's tick turned on or off. */
export function toggleTaskLine(text: string, line: TaskLine): string {
  const next = line.checked ? ' ' : 'x';
  return `${text.slice(0, line.markOffset)}${next}${text.slice(line.markOffset + 1)}`;
}

/** A new item in the same list: the same indent and bullet, an empty box. */
export function nextTaskLine(indent: string, marker: string): string {
  return `\n${indent}${marker} [ ] `;
}
