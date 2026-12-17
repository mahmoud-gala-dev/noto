export interface Snippet {
  /** Which note the code lives in, and what that note is called. */
  noteId: string;
  noteTitle: string;
  /** The language named on the fence, empty when it names none. */
  language: string;
  /** The words the fence carries after `tags:`, so a snippet can be found by topic. */
  tags: string[];
  /** The code itself, without the fences. */
  code: string;
  /** The line the fence opens on, counting from one. */
  line: number;
  /** Where the fence opens in the note's text. */
  offset: number;
}

const FENCE = /^\s{0,3}(`{3,}|~{3,})(.*)$/;

/** The language and the tags a fence's info string carries. */
export function readFenceInfo(info: string): { language: string; tags: string[] } {
  const words = info.trim().split(/\s+/).filter((word) => word.length > 0);
  let language = '';
  const tags: string[] = [];
  for (const word of words) {
    if (word.toLowerCase().startsWith('tags:')) {
      for (const tag of word.slice(5).split(',')) {
        const clean = tag.trim().replace(/^#/, '');
        if (clean.length > 0) tags.push(clean);
      }
      continue;
    }
    if (word.startsWith('#')) {
      const clean = word.replace(/^#+/, '');
      if (clean.length > 0) tags.push(clean);
      continue;
    }
    if (language === '' && /^[A-Za-z0-9+#._-]+$/.test(word)) language = word.toLowerCase();
  }
  return { language, tags };
}

/** Every fenced code block in a note, in the order it appears. */
export function parseSnippets(text: string): Omit<Snippet, 'noteId' | 'noteTitle'>[] {
  const snippets: Omit<Snippet, 'noteId' | 'noteTitle'>[] = [];
  const lines = text.split('\n');
  let offset = 0;
  let open: { marker: string; length: number; language: string; tags: string[]; line: number; offset: number; body: string[] } | null = null;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] as string;
    const fence = FENCE.exec(line);
    if (!fence) {
      if (open) open.body.push(line);
      offset += line.length + 1;
      continue;
    }
    const marker = fence[1][0];
    const run = fence[1].length;
    if (!open) {
      const info = readFenceInfo(fence[2] ?? '');
      open = { marker, length: run, language: info.language, tags: info.tags, line: index + 1, offset, body: [] };
    } else if (marker === open.marker && run >= open.length) {
      const code = open.body.join('\n');
      if (code.trim().length > 0) {
        snippets.push({ language: open.language, tags: open.tags, code, line: open.line, offset: open.offset });
      }
      open = null;
    } else {
      // A different fence inside an open block is just code.
      open.body.push(line);
    }
    offset += line.length + 1;
  }
  if (open) {
    const code = open.body.join('\n');
    if (code.trim().length > 0) {
      snippets.push({ language: open.language, tags: open.tags, code, line: open.line, offset: open.offset });
    }
  }
  return snippets;
}

/**
 * The snippets a query keeps: a language, a tag, a word of the code or of the
 * note's title all count, and an empty query keeps everything.
 */
export function filterSnippets(snippets: readonly Snippet[], query: string): Snippet[] {
  const needle = query.trim().toLowerCase();
  if (needle.length === 0) return [...snippets];
  return snippets.filter((snippet) => {
    if (snippet.language.toLowerCase().includes(needle)) return true;
    if (snippet.tags.some((tag) => tag.toLowerCase().includes(needle))) return true;
    if (snippet.noteTitle.toLowerCase().includes(needle)) return true;
    return snippet.code.toLowerCase().includes(needle);
  });
}

/** Every language in the list, once, in alphabetical order. */
export function snippetLanguages(snippets: readonly Snippet[]): string[] {
  const seen = new Set<string>();
  for (const snippet of snippets) if (snippet.language) seen.add(snippet.language);
  return [...seen].sort();
}
