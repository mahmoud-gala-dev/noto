export interface OutlineHeading {
  /** 1 for `#`, 2 for `##`, and so on. */
  level: number;
  /** The heading's own text, without the hashes or closing hashes. */
  text: string;
  /** Where the heading starts in the markdown, counting from zero. */
  offset: number;
  /** Which heading this is among all of them, so a view can find the element. */
  index: number;
}

const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*)$/;

/**
 * The headings of a note, in the order they appear.
 *
 * A line inside a fenced code block is never a heading, however many hashes it
 * starts with, because that is code and not structure.
 */
export function parseOutline(text: string): OutlineHeading[] {
  const headings: OutlineHeading[] = [];
  let offset = 0;
  let fence: { marker: string; length: number } | null = null;
  for (const line of text.split('\n')) {
    const fenceMatch = FENCE.exec(line);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      const run = fenceMatch[1].length;
      if (fence === null) fence = { marker, length: run };
      else if (fence.marker === marker && run >= fence.length) fence = null;
      offset += line.length + 1;
      continue;
    }
    if (fence === null) {
      const match = HEADING.exec(line);
      if (match) {
        const body = match[2].replace(/\s+#+\s*$/, '').trim();
        if (body.length > 0) {
          headings.push({
            level: match[1].length,
            text: body,
            offset,
            index: headings.length,
          });
        }
      }
    }
    offset += line.length + 1;
  }
  return headings;
}
