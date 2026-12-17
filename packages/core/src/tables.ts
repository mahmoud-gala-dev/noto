/**
 * Markdown tables as text.
 *
 * The plain editor keeps a note as source, so a table there is the same GFM
 * block the rich view reads. Every table action on that side is a pure edit of
 * the text: no DOM, no editor instance, so the same code runs in the browser
 * and in the desktop shell, and it can be tested without a renderer.
 *
 * A table is a header row, a divider row, then zero or more body rows. Anything
 * that does not match that shape is left alone rather than guessed at.
 */

export interface MarkdownTable {
  /** Offset of the first character of the header row. */
  start: number;
  /** Offset just past the last character of the last row. */
  end: number;
  /** Content rows: the header first, then the body. The divider is not a row. */
  rows: string[][];
  /** Which entry of `rows` the caret sits in. */
  row: number;
  /** Which cell of that row the caret sits in. */
  column: number;
}

export type TableOp =
  | 'addRowAbove'
  | 'addRowBelow'
  | 'deleteRow'
  | 'addColumnBefore'
  | 'addColumnAfter'
  | 'deleteColumn'
  | 'deleteTable';

/**
 * The row that only carries dashes: it says which columns are header cells.
 * A table needs a pipe in that row, which keeps a plain `---` rule under a
 * paragraph that happens to contain a pipe from being read as a table.
 */
export function isTableDivider(line: string): boolean {
  if (!line.includes('|') || !line.includes('-')) return false;
  if (!/^[\s|:-]+$/.test(line)) return false;
  const cells = splitTableRow(line);
  return cells.length > 0 && cells.every((cell) => /^:?-+:?$/.test(cell));
}

const leadingPipe = (line: string): boolean => /^\s*\|/.test(line);

const trailingPipe = (line: string): boolean => /(?<!\\)\|\s*$/.test(line);

/**
 * One row's cells. A `|` inside a cell is written `\|`, and the outer pipes are
 * optional, which is what the GFM readers on the other side accept too.
 */
export function splitTableRow(line: string): string[] {
  let text = line.trim();
  if (leadingPipe(text)) text = text.replace(/^\s*\|/, '');
  if (trailingPipe(text)) text = text.replace(/(?<!\\)\|\s*$/, '');
  const cells: string[] = [];
  let current = '';
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '\\' && text[index + 1] === '|') {
      current += '|';
      index += 1;
      continue;
    }
    if (char === '|') {
      cells.push(current.trim());
      current = '';
      continue;
    }
    current += char;
  }
  cells.push(current.trim());
  return cells;
}

/** One row, padded to `width` cells so every line of a table has the same shape. */
export function formatTableRow(cells: readonly string[], width = cells.length): string {
  const padded = Array.from({ length: Math.max(1, width) }, (_unused, index) =>
    (cells[index] ?? '').replace(/\|/g, '\\|').trim(),
  );
  return `| ${padded.join(' | ')} |`;
}

/** A new table: `rows` counts the header row, so the smallest table is 2 rows. */
export function emptyTable(rows: number, columns: number): string {
  const height = Math.max(2, Math.min(200, Math.round(rows)));
  const width = Math.max(1, Math.min(30, Math.round(columns)));
  const header = formatTableRow(Array.from({ length: width }, () => ''), width);
  const divider = `| ${Array.from({ length: width }, () => '---').join(' | ')} |`;
  const body = Array.from({ length: height - 1 }, () => formatTableRow(Array.from({ length: width }, () => ''), width));
  return [header, divider, ...body].join('\n');
}

interface Line {
  start: number;
  end: number;
  text: string;
}

function linesOf(text: string): Line[] {
  const lines: Line[] = [];
  let start = 0;
  for (let index = 0; index <= text.length; index += 1) {
    if (index === text.length || text[index] === '\n') {
      lines.push({ start, end: index, text: text.slice(start, index) });
      start = index + 1;
    }
  }
  return lines;
}

/** The table the caret is inside, or null when it is not inside one. */
export function findTableAt(text: string, caret: number): MarkdownTable | null {
  const lines = linesOf(text);
  const position = Math.max(0, Math.min(caret, text.length));
  let index = lines.findIndex((line) => position >= line.start && position <= line.end);
  if (index === -1) index = lines.length - 1;
  if (!(lines[index] as Line).text.includes('|')) return null;

  let from = index;
  while (from > 0 && (lines[from - 1] as Line).text.includes('|')) from -= 1;
  let to = index;
  while (to < lines.length - 1 && (lines[to + 1] as Line).text.includes('|')) to += 1;

  const block = lines.slice(from, to + 1);
  const dividerIndex = block.findIndex((line) => isTableDivider(line.text));
  if (dividerIndex < 1) return null;
  // Rows after a blank line or a paragraph are a new block, not this table.
  const content = [...block.slice(0, dividerIndex), ...block.slice(dividerIndex + 1)];
  const rows = content.map((line) => splitTableRow(line.text));

  const lineOffset = position - (lines[index] as Line).start;
  const rawLine = (lines[index] as Line).text;
  const pipesBefore = (rawLine.slice(0, lineOffset).match(/\|/g) ?? []).length;
  const column = Math.max(
    0,
    Math.min((rows[0]?.length ?? 1) - 1, pipesBefore - (leadingPipe(rawLine) ? 1 : 0)),
  );
  const row = index <= from + dividerIndex ? 0 : Math.max(0, index - from - dividerIndex);

  return {
    start: (lines[from] as Line).start,
    end: (lines[to] as Line).end,
    rows,
    row: Math.min(rows.length - 1, row),
    column,
  };
}

/** The block as text, with a divider sized to the widest row. */
export function formatTable(rows: readonly string[][]): string {
  const width = Math.max(1, ...rows.map((row) => row.length));
  const [header, ...body] = rows;
  const lines = [
    formatTableRow(header ?? [], width),
    `| ${Array.from({ length: width }, () => '---').join(' | ')} |`,
    ...body.map((row) => formatTableRow(row, width)),
  ];
  return lines.join('\n');
}

/**
 * One table action applied to the text around the caret. Returns null when the
 * caret is not inside a table, so the caller can say so instead of writing a
 * table somewhere the person did not ask for.
 */
export function applyTableOp(
  text: string,
  caret: number,
  op: TableOp,
): { text: string; caret: number } | null {
  const table = findTableAt(text, caret);
  if (!table) return null;
  if (op === 'deleteTable') return { text: removeBlock(text, table), caret: table.start };

  const width = Math.max(1, ...table.rows.map((row) => row.length));
  const rows = table.rows.map((row) =>
    Array.from({ length: width }, (_unused, index) => row[index] ?? ''),
  );
  const blank = () => Array.from({ length: width }, () => '');

  let next = rows;
  let row = table.row;
  let column = table.column;

  switch (op) {
    case 'addRowAbove':
    case 'addRowBelow': {
      // The header row stays first, so "above" the header is the first body row.
      const at = op === 'addRowAbove' ? Math.max(1, table.row) : table.row + 1;
      next = [...rows.slice(0, at), blank(), ...rows.slice(at)];
      row = at;
      break;
    }
    case 'deleteRow': {
      if (rows.length <= 1) return { text: removeBlock(text, table), caret: table.start };
      next = rows.filter((_cells, index) => index !== table.row);
      row = Math.min(next.length - 1, Math.max(1, table.row));
      break;
    }
    case 'addColumnBefore':
    case 'addColumnAfter': {
      const at = op === 'addColumnBefore' ? table.column : table.column + 1;
      next = rows.map((cells) => [...cells.slice(0, at), '', ...cells.slice(at)]);
      column = at;
      break;
    }
    case 'deleteColumn': {
      if (width <= 1) return { text: removeBlock(text, table), caret: table.start };
      next = rows.map((cells) => cells.filter((_cell, index) => index !== table.column));
      column = Math.min(table.column, width - 2);
      break;
    }
    default:
      return null;
  }

  const block = formatTable(next);
  return { text: `${text.slice(0, table.start)}${block}${text.slice(table.end)}`, caret: caretIn(block, table.start, row, column) };
}

/** Where the caret lands inside a rebuilt block: the start of the cell acted on. */
function caretIn(block: string, start: number, row: number, column: number): number {
  const lines = block.split('\n');
  // Line 0 is the header, line 1 the divider, so body row 1 is line 2.
  const lineIndex = Math.min(lines.length - 1, row === 0 ? 0 : row + 1);
  let offset = start;
  for (let index = 0; index < lineIndex; index += 1) offset += (lines[index] ?? '').length + 1;
  const line = lines[lineIndex] ?? '';
  const pipes: number[] = [];
  for (let index = 0; index < line.length; index += 1) {
    if (line[index] === '|' && line[index - 1] !== '\\') pipes.push(index);
  }
  const opening = pipes[Math.min(pipes.length - 1, column)];
  return offset + (opening === undefined ? line.length : Math.min(line.length, opening + 2));
}

/** The table gone, with the blank line that separated it from the text around it. */
function removeBlock(text: string, table: MarkdownTable): string {
  const before = text.slice(0, table.start).replace(/\n+$/, '');
  const after = text.slice(table.end).replace(/^\n+/, '');
  if (before === '') return after;
  if (after === '') return before;
  return `${before}\n${after}`;
}

/**
 * A whole table block in the text, for the live preview in the plain editor.
 *
 * `findTableAt` answers "which table is the caret in" for a table action. This
 * answers "where are the tables", which is what a preview needs: the range it
 * covers, the rows it shows and where each row's line starts.
 */
export interface TableBlock {
  /** Offset of the first character of the header row. */
  start: number;
  /** Offset just past the last character of the last row, before any newline. */
  end: number;
  /** Content rows: the header first, then the body. The divider is not a row. */
  rows: string[][];
  /** The document offsets of each content line, in the same order as `rows`. */
  lines: { start: number; end: number }[];
}

/** Whether a table block covers `position`, ends included. */
export function isInsideTableBlock(block: TableBlock, position: number): boolean {
  return position >= block.start && position <= block.end;
}

/**
 * Every table in the text, in document order. A fenced code block is skipped:
 * a table inside a fence is code the person wrote on purpose, not a table.
 */
export function findTableBlocks(text: string): TableBlock[] {
  const lines = linesOf(text);
  const blocks: TableBlock[] = [];
  let index = 0;
  let fenced = false;

  while (index < lines.length) {
    const line = lines[index] as Line;
    if (/^\s*(```|~~~)/.test(line.text)) {
      fenced = !fenced;
      index += 1;
      continue;
    }
    const divider = lines[index + 1] as Line | undefined;
    if (
      !fenced &&
      line.text.includes('|') &&
      divider !== undefined &&
      isTableDivider(divider.text) &&
      !isTableDivider(line.text)
    ) {
      const rows = [splitTableRow(line.text)];
      const rowLines = [{ start: line.start, end: line.end }];
      let cursor = index + 2;
      while (cursor < lines.length) {
        const row = lines[cursor] as Line;
        if (!row.text.includes('|')) break;
        rows.push(splitTableRow(row.text));
        rowLines.push({ start: row.start, end: row.end });
        cursor += 1;
      }
      const last = rowLines[rowLines.length - 1] as { start: number; end: number };
      blocks.push({ start: line.start, end: last.end, rows, lines: rowLines });
      index = cursor;
      continue;
    }
    index += 1;
  }

  return blocks;
}

/** The table block the position is inside, or null. */
export function tableBlockAt(text: string, position: number): TableBlock | null {
  const point = Math.max(0, Math.min(position, text.length));
  return findTableBlocks(text).find((block) => isInsideTableBlock(block, point)) ?? null;
}

/**
 * The table with one cell's text replaced. The block is rebuilt at the same
 * place, with every row the same width, so a cell edited in the preview leaves
 * a table the rich view reads the same way.
 */
export function setTableCell(
  text: string,
  block: TableBlock,
  row: number,
  column: number,
  value: string,
): string {
  const width = Math.max(1, ...block.rows.map((cells) => cells.length));
  const rows = block.rows.map((cells, rowIndex) =>
    Array.from({ length: width }, (_unused, columnIndex) =>
      rowIndex === row && columnIndex === column ? value : (cells[columnIndex] ?? ''),
    ),
  );
  return `${text.slice(0, block.start)}${formatTable(rows)}${text.slice(block.end)}`;
}

/** The table rebuilt from rows a preview edited, for one change of the block. */
export function tableBlockText(rows: readonly string[][]): string {
  return formatTable(rows);
}
