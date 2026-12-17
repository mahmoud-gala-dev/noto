/**
 * Finding a word in a note, the way Arabic is actually written.
 *
 * The same word is written several ways: with or without the short vowels,
 * with a bare alef or a hamza on it, with a final ya or an alef maqsura. A
 * search that only matched the exact bytes would miss most of them, so the text
 * and the query are both folded to one shape before they are compared, and the
 * offsets that come back point at the text as it was typed, so a hit can be
 * highlighted in place.
 */

export interface SearchMatch {
  /** Offset of the first character of the match, in the original text. */
  start: number;
  /** Offset just past the last character of the match. */
  end: number;
}

export interface SearchSnippet {
  before: string;
  match: string;
  after: string;
  /** True when the text was cut on that side. */
  cutStart: boolean;
  cutEnd: boolean;
}

export interface NoteSearchResult {
  noteId: string;
  title: string;
  text: string;
  /** The hits in the note's own text. */
  matches: SearchMatch[];
  /** The title holds the query too, which is worth showing first. */
  titleMatch: boolean;
}

/** Short vowels, the marks that carry them, and the tatweel: none of them are
 *  part of the word, so none of them can stop a match. */
const DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/;

/** One shape per letter for the ones Arabic writes more than one way. */
const LETTER_FORMS: Record<string, string> = {
  '\u0623': '\u0627', // أ
  '\u0625': '\u0627', // إ
  '\u0622': '\u0627', // آ
  '\u0671': '\u0627', // ٱ
  '\u0672': '\u0627',
  '\u0673': '\u0627',
  '\u0649': '\u064A', // ى -> ي
  '\u0626': '\u064A', // ئ -> ي
  '\u0624': '\u0648', // ؤ -> و
  '\u0629': '\u0647', // ة -> ه
  '\u06C0': '\u0647',
  '\u06D5': '\u0647',
};

export interface FoldedText {
  /** The text with the marks removed and the letters unified, lower-cased. */
  text: string;
  /** For every character of `text`, the offset it came from in the input. */
  map: number[];
}

/** Where the kept searches live in the store. */
export const SAVED_SEARCHES_KEY = 'savedSearches';

/** Folds text for comparison, keeping the way back to the original offsets. */
export function foldForSearch(input: string): FoldedText {
  const out: string[] = [];
  const map: number[] = [];
  for (let index = 0; index < input.length; index += 1) {
    const char = input[index] as string;
    if (DIACRITICS.test(char)) continue;
    const folded = LETTER_FORMS[char] ?? char.toLowerCase();
    out.push(folded);
    map.push(index);
  }
  return { text: out.join(''), map };
}

/** Every place the query appears in the text, as offsets of the original text. */
export function findMatches(text: string, query: string): SearchMatch[] {
  const needle = foldForSearch(query).text.trim();
  if (needle.length === 0) return [];
  const haystack = foldForSearch(text);
  const matches: SearchMatch[] = [];
  let from = 0;
  for (;;) {
    const at = haystack.text.indexOf(needle, from);
    if (at === -1) break;
    const start = haystack.map[at] ?? 0;
    const lastFolded = at + needle.length - 1;
    const end = (haystack.map[lastFolded] ?? start) + 1;
    matches.push({ start, end: Math.max(end, start + 1) });
    from = at + needle.length;
  }
  return matches;
}

/** The line around a hit, with the words either side of it, for a result row. */
export function makeSnippet(text: string, match: SearchMatch, radius = 42): SearchSnippet {
  const flat = text.replace(/\r\n/g, '\n');
  let from = Math.max(0, match.start - radius);
  let to = Math.min(flat.length, match.end + radius);
  // A snippet is one line: it starts and ends on a line break where there is one
  // nearby, so the words around the hit are whole words.
  const lineStart = flat.lastIndexOf('\n', match.start - 1) + 1;
  const lineEnd = flat.indexOf('\n', match.end);
  if (lineStart > from) from = lineStart;
  if (lineEnd !== -1 && lineEnd < to) to = lineEnd;
  const cutStart = from > 0 && flat[from - 1] !== '\n';
  const cutEnd = to < flat.length && flat[to] !== '\n';
  return {
    before: flat.slice(from, Math.min(match.start, to)).replace(/\n/g, ' '),
    match: flat.slice(match.start, Math.min(match.end, to)).replace(/\n/g, ' '),
    after: flat.slice(Math.min(match.end, to), to).replace(/\n/g, ' '),
    cutStart,
    cutEnd,
  };
}

/** The notes that hold the query, in the order they were given. */
export function searchNotes(
  notes: readonly { id: string; title: string; text: string }[],
  query: string,
): NoteSearchResult[] {
  const needle = query.trim();
  if (needle.length === 0) return [];
  const results: NoteSearchResult[] = [];
  for (const note of notes) {
    const matches = findMatches(note.text, needle);
    const titleMatch = findMatches(note.title, needle).length > 0;
    if (matches.length === 0 && !titleMatch) continue;
    results.push({ noteId: note.id, title: note.title, text: note.text, matches, titleMatch });
  }
  return results;
}

/** A whole title match first, then the notes with more hits, then the rest. */
export function rankResults(results: readonly NoteSearchResult[], query: string): NoteSearchResult[] {
  const needle = foldForSearch(query).text.trim();
  const score = (result: NoteSearchResult): number => {
    const title = foldForSearch(result.title).text;
    const inTitle = result.titleMatch || (needle.length > 0 && title.includes(needle)) ? 1000 : 0;
    const starts = title.startsWith(needle) ? 500 : 0;
    return inTitle + starts + Math.min(99, result.matches.length);
  };
  return [...results].sort((a, b) => score(b) - score(a));
}
