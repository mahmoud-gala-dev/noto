/**
 * A note per day, and the line that puts the days in order.
 *
 * The title is the date as a person reads it, which is not something a program
 * can sort. So the day also writes itself into the note as one blockquote line,
 * `> 2026-12-17`, and that is what the timeline reads.
 */

export interface DailyNote {
  id: string;
  title: string;
  text: string;
  /** The day the note says it is, or null when it does not say. */
  date: string | null;
  createdAt: number;
}

const DAY_LINE = /^\s*>\s*(\d{4}-\d{2}-\d{2})\s*$/m;

/** The day a note carries, from the one line the day writes at its top. */
export function dailyDate(text: string): string | null {
  const match = DAY_LINE.exec(text);
  return match ? (match[1] ?? null) : null;
}

/** The newest day first; a note that names no day falls back to when it was made. */
export function sortDaily(notes: readonly DailyNote[]): DailyNote[] {
  return [...notes].sort((a, b) => {
    const left = a.date ?? new Date(a.createdAt).toISOString().slice(0, 10);
    const right = b.date ?? new Date(b.createdAt).toISOString().slice(0, 10);
    if (left === right) return b.createdAt - a.createdAt;
    return left < right ? 1 : -1;
  });
}

/** The note a day starts as: the day itself, a list, and a link back. */
export function dailyStarter(dateIso: string, previous: { title: string; date: string } | null): string {
  const lines = [`> ${dateIso}`, '', '## ما تم اليوم', '', '- [ ] ', '', '## بكرة', '', '- [ ] '];
  if (previous) {
    lines.push('', `اليوم اللي فات: ${previous.title}`);
  }
  return `${lines.join('\n')}\n`;
}

/** Whether a note is the one for a given day. */
export function isDay(note: DailyNote, dateIso: string): boolean {
  if (note.date) return note.date === dateIso;
  return note.title.includes(dateIso);
}
