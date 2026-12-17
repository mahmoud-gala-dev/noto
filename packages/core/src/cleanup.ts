/**
 * Tidying markdown that arrived from somewhere else.
 *
 * Text pasted out of an AI tool usually carries what a chat window added: a
 * bullet glyph instead of a dash, escaped asterisks, curly quotes, invisible
 * direction marks, and gaps of four blank lines. None of it is content, and all
 * of it shows in a note, so this rewrites it into the markdown a person writes.
 * It never drops words: every rule below changes characters, not lines.
 */

export interface CleanupResult {
  text: string;
  /** One line per kind of change that was made, so the app can say what it did. */
  changes: string[];
}

const INVISIBLE = /[\u200B\u200C\u200D\uFEFF\u2060]/g;
const DIRECTION_MARKS = /[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

/** Straight quotes and apostrophes, which is what the notes use. */
function straightQuotes(text: string): string {
  return text
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/\u2026/g, '...');
}

/** `** text **` is emphasis that lost its grip; it reads as bold, so make it bold. */
function tightenEmphasis(text: string): string {
  return text
    .replace(/(\*\*|__)\s+([^\n]*?)\s+\1/g, '$1$2$1')
    .replace(/(^|[\s(])\*\s+([^\n*]+?)\s+\*(?=[\s).,؛،]|$)/g, '$1*$2*');
}

/** Bullets a chat window draws, turned into the list marker a note understands. */
function dashBullets(text: string): string {
  return text.replace(/^(\s*)[•·▪◦‣⁃]\s+/gm, '$1- ');
}

/** An escaped character that only needed escaping inside the tool it came from. */
function unescapeMarkdown(text: string): string {
  return text.replace(/\\([\\`*_{}[\]()#+\-.!>|~])/g, '$1');
}

/** Trailing spaces, and more than one blank line between blocks. */
function tidySpacing(text: string): string {
  return text
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\n+/, '')
    .replace(/\n+$/, '\n');
}

/** Numbers a chat window writes as `1)` or `1.` inside a list of dashes. */
function orderedMarkers(text: string): string {
  return text.replace(/^(\s*)(\d+)\)\s+/gm, '$1$2. ');
}

export function cleanMarkdown(input: string): CleanupResult {
  const changes: string[] = [];
  let text = input;

  const withoutInvisible = text.replace(INVISIBLE, '').replace(DIRECTION_MARKS, '');
  if (withoutInvisible !== text) changes.push('invisible');
  text = withoutInvisible;

  const quoted = straightQuotes(text);
  if (quoted !== text) changes.push('quotes');
  text = quoted;

  const bullets = dashBullets(text);
  if (bullets !== text) changes.push('bullets');
  text = bullets;

  const ordered = orderedMarkers(text);
  if (ordered !== text) changes.push('numbers');
  text = ordered;

  const unescaped = unescapeMarkdown(text);
  if (unescaped !== text) changes.push('escapes');
  text = unescaped;

  const emphasis = tightenEmphasis(text);
  if (emphasis !== text) changes.push('emphasis');
  text = emphasis;

  const spaced = tidySpacing(text);
  if (spaced !== text) changes.push('spacing');
  text = spaced;

  return { text, changes };
}
