import { describe, expect, it } from 'vitest';
import { applyTableOp, emptyTable, findTableAt, formatTable, splitTableRow } from '@noto/core';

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
