import { describe, expect, it } from 'vitest';
import {
  applyTableOp,
  emptyTable,
  findTableAt,
  findTableBlocks,
  formatTable,
  setTableCell,
  splitTableRow,
  tableBlockAt,
} from '@noto/core';

const TABLE = 'قبل\n\n| الشركة | الحالة |\n| --- | --- |\n| Lipton | مكتمل |\n\nبعد';

/** The caret at the start of the body row's first cell. */
const bodyCaret = TABLE.indexOf('| Lipton') + 2;
/** The caret inside the header's second cell. */
const headerCaret = TABLE.indexOf('الحالة') + 1;

describe('a new table', () => {
  it('is a header row, a divider and the body rows asked for', () => {
    expect(emptyTable(3, 2)).toBe('|  |  |\n| --- | --- |\n|  |  |\n|  |  |');
  });

  it('never goes below one column or two rows', () => {
    expect(emptyTable(0, 0)).toBe('|  |\n| --- |\n|  |');
  });
});

describe('reading a table around the caret', () => {
  it('finds the table, the row and the column the caret is in', () => {
    const found = findTableAt(TABLE, bodyCaret);
    expect(found).not.toBeNull();
    expect(found?.rows).toEqual([
      ['الشركة', 'الحالة'],
      ['Lipton', 'مكتمل'],
    ]);
    expect(found?.row).toBe(1);
    expect(found?.column).toBe(0);
    expect(TABLE.slice(found?.start, found?.end)).toBe(
      '| الشركة | الحالة |\n| --- | --- |\n| Lipton | مكتمل |',
    );
  });

  it('puts a caret in the header on row zero', () => {
    const found = findTableAt(TABLE, headerCaret);
    expect(found?.row).toBe(0);
    expect(found?.column).toBe(1);
  });

  it('reports nothing outside a table, and nothing for pipes without a divider', () => {
    expect(findTableAt(TABLE, 2)).toBeNull();
    expect(findTableAt('a | b\nc | d', 2)).toBeNull();
  });

  it('splits cells on pipes and keeps an escaped one', () => {
    expect(splitTableRow('| a | b |')).toEqual(['a', 'b']);
    expect(splitTableRow('a | b')).toEqual(['a', 'b']);
    expect(splitTableRow('| x \\| y | z |')).toEqual(['x | y', 'z']);
  });
});

describe('table actions on the text', () => {
  it('adds a row below the row the caret is in', () => {
    const result = applyTableOp(TABLE, bodyCaret, 'addRowBelow');
    expect(result?.text).toBe(
      'قبل\n\n| الشركة | الحالة |\n| --- | --- |\n| Lipton | مكتمل |\n|  |  |\n\nبعد',
    );
  });

  it('adds a row above the body row, keeping the header first', () => {
    const result = applyTableOp(TABLE, bodyCaret, 'addRowAbove');
    expect(result?.text.split('\n').slice(2, 6)).toEqual([
      '| الشركة | الحالة |',
      '| --- | --- |',
      '|  |  |',
      '| Lipton | مكتمل |',
    ]);
  });

  it('adds a column after the caret column on every row', () => {
    const result = applyTableOp(TABLE, bodyCaret, 'addColumnAfter');
    expect(result?.text).toContain('| الشركة |  | الحالة |');
    expect(result?.text).toContain('| Lipton |  | مكتمل |');
  });

  it('deletes the row and the column the caret is in', () => {
    expect(applyTableOp(TABLE, bodyCaret, 'deleteRow')?.text).toBe(
      'قبل\n\n| الشركة | الحالة |\n| --- | --- |\n\nبعد',
    );
    expect(applyTableOp(TABLE, headerCaret, 'deleteColumn')?.text).toBe(
      'قبل\n\n| الشركة |\n| --- |\n| Lipton |\n\nبعد',
    );
  });

  it('drops the whole table, and the blank line it sat on', () => {
    const result = applyTableOp(TABLE, bodyCaret, 'deleteTable');
    expect(result?.text).toBe('قبل\nبعد');
  });

  it('removes the table when the last column goes', () => {
    const single = '| a |\n| --- |\n| 1 |';
    expect(applyTableOp(single, 2, 'deleteColumn')?.text).toBe('');
  });

  it('refuses when the caret is not in a table', () => {
    expect(applyTableOp('just words', 3, 'addRowBelow')).toBeNull();
  });

  it('leaves the caret inside the cell it acted on', () => {
    const result = applyTableOp(TABLE, bodyCaret, 'addColumnAfter');
    expect(result).not.toBeNull();
    const rows = (result?.text ?? '').split('\n');
    const line = rows.find((row) => row.startsWith('| Lipton')) ?? '';
    expect(line).toBe('| Lipton |  | مكتمل |');
    // The caret sits in the new, empty cell: right after its opening pipe.
    expect(result?.text[result.caret]).toBe(' ');
  });

  it('writes a table the bridge reads back unchanged', () => {
    const rows = [
      ['a', 'b'],
      ['1', '2'],
    ];
    expect(formatTable(rows)).toBe('| a | b |\n| --- | --- |\n| 1 | 2 |');
  });
});

describe('finding the tables in a note', () => {
  it('finds his empty two-column table and keeps both empty cells', () => {
    const text = 'الجدول\n\n| | |\n|---|---|\n| | |\n\nبعده';
    const blocks = findTableBlocks(text);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]?.rows).toEqual([
      ['', ''],
      ['', ''],
    ]);
    const block = blocks[0];
    expect(text.slice(block?.start, block?.end)).toBe('| | |\n|---|---|\n| | |');
  });

  it('reports a table with a header and no body rows', () => {
    const blocks = findTableBlocks('| a | b |\n| --- | --- |');
    expect(blocks[0]?.rows).toEqual([['a', 'b']]);
  });

  it('leaves a table inside a code fence alone', () => {
    const text = '```\n| a | b |\n| --- | --- |\n```';
    expect(findTableBlocks(text)).toEqual([]);
  });

  it('does not read a rule under a line with a pipe as a table', () => {
    expect(findTableBlocks('a | b\n---')).toEqual([]);
  });

  it('finds the block the caret is in, and nothing outside it', () => {
    const text = 'قبل\n\n| a | b |\n| --- | --- |\n| c | d |\n\nبعد';
    expect(tableBlockAt(text, text.indexOf('c'))?.rows[1]).toEqual(['c', 'd']);
    expect(tableBlockAt(text, text.indexOf('بعد'))).toBeNull();
    expect(tableBlockAt(text, 0)).toBeNull();
  });

  it('replaces one cell and leaves the rest of the note as it was', () => {
    const text = 'قبل\n\n| | |\n|---|---|\n| | |\n\nبعد';
    const block = tableBlockAt(text, text.indexOf('| | |'));
    expect(block).not.toBeNull();
    const next = setTableCell(text, block!, 1, 1, 'تم');
    expect(next).toBe('قبل\n\n|  |  |\n| --- | --- |\n|  | تم |\n\nبعد');
    expect(splitTableRow(next.split('\n')[4] ?? '')).toEqual(['', 'تم']);
  });
});
