/**
 * Which project a note belongs to, and the report that comes out of it.
 *
 * The tag is one word the user puts on a note; the report reads the ticked
 * boxes of every tagged note and puts them under their project. Nothing here
 * writes: it decides what the report says, and the app puts it in a note.
 */

export type ProjectMap = Record<string, string>;

export const PROJECTS_KEY = 'noteProjects';

/** The project a note carries, or an empty string when it carries none. */
export function projectOf(projects: ProjectMap, documentId: string): string {
  return (projects[documentId] ?? '').trim();
}

/** The projects in use, once each, in alphabetical order. */
export function projectNames(projects: ProjectMap): string[] {
  const seen = new Set<string>();
  for (const value of Object.values(projects)) {
    const name = value.trim();
    if (name.length > 0) seen.add(name);
  }
  return [...seen].sort((a, b) => a.localeCompare(b, 'ar'));
}

/** The ticked items of a note, as their own text without the box. */
export function doneItems(text: string): string[] {
  const items: string[] = [];
  let fenced = false;
  for (const line of text.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) {
      fenced = !fenced;
      continue;
    }
    if (fenced) continue;
    const match = /^\s*[-*+]\s+\[[xX]\]\s+(.+?)\s*$/.exec(line);
    if (match) items.push(match[1] ?? '');
  }
  return items.filter((item) => item.length > 0);
}

export interface ReportNote {
  id: string;
  title: string;
  text: string;
}

export interface ReportGroup {
  project: string;
  items: { noteTitle: string; text: string }[];
}

export interface ReportOptions {
  /** The day the report is for, as it should read in the title. */
  dateLabel: string;
  /** The heading of the notes that carry no project. */
  untagged: string;
}

/** The ticked items of every note, grouped by the project its tag names. */
export function groupDone(notes: readonly ReportNote[], projects: ProjectMap, untagged: string): ReportGroup[] {
  const groups = new Map<string, ReportGroup>();
  for (const note of notes) {
    const items = doneItems(note.text);
    if (items.length === 0) continue;
    const project = projectOf(projects, note.id) || untagged;
    const group = groups.get(project) ?? { project, items: [] };
    for (const text of items) group.items.push({ noteTitle: note.title, text });
    groups.set(project, group);
  }
  return [...groups.values()].sort((a, b) => {
    if (a.project === untagged) return 1;
    if (b.project === untagged) return -1;
    return a.project.localeCompare(b.project, 'ar');
  });
}

/** The report as markdown, ready to be a note of its own. */
export function buildAchievementReport(
  notes: readonly ReportNote[],
  projects: ProjectMap,
  options: ReportOptions,
): { markdown: string; groups: ReportGroup[]; total: number } {
  const groups = groupDone(notes, projects, options.untagged);
  const total = groups.reduce((sum, group) => sum + group.items.length, 0);
  const lines: string[] = [`# ${options.dateLabel}`, ''];
  if (groups.length === 0) {
    lines.push('ما فيش حاجة متعلمة خلاص النهاردة.', '');
    return { markdown: lines.join('\n'), groups, total };
  }
  for (const group of groups) {
    lines.push(`## ${group.project}`, '');
    for (const item of group.items) lines.push(`- ${item.text}`);
    lines.push('');
  }
  return { markdown: lines.join('\n'), groups, total };
}

/** The list a day starts from, one line per project the user already uses. */
export function todayTemplate(projects: readonly string[]): string {
  const lines = ['## ما تم اليوم', ''];
  for (const project of projects) lines.push(`- [ ] [${project}] `);
  if (projects.length === 0) lines.push('- [ ] ');
  lines.push('', '## بكرة', '', '- [ ] ');
  return lines.join('\n');
}
