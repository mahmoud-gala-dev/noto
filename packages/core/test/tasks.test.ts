import { describe, expect, it } from 'vitest';
import { findTaskLines, nextTaskLine, toggleTaskLine } from '@noto/core';

describe('task items in a note', () => {
  it('finds an open and a done item, with their text', () => {
    const text = 'قبل\n- [ ] اتصال بالعميل\n- [x] تقرير\nبعد';
    const lines = findTaskLines(text);
    expect(lines).toHaveLength(2);
    expect(lines[0]?.checked).toBe(false);
    expect(lines[0]?.text).toBe('اتصال بالعميل');
    expect(lines[1]?.checked).toBe(true);
    expect(lines[1]?.text).toBe('تقرير');
  });

  it('points at the mark so a tick is one character of the document', () => {
    const text = '- [ ] مهمة';
    const line = findTaskLines(text)[0];
    expect(line).not.toBeUndefined();
    expect(text[line!.markOffset]).toBe(' ');
    expect(toggleTaskLine(text, line!)).toBe('- [x] مهمة');
    expect(toggleTaskLine('- [x] مهمة', findTaskLines('- [x] مهمة')[0]!)).toBe('- [ ] مهمة');
  });

  it('keeps the indent and the bullet of a nested item', () => {
    const line = findTaskLines('  * [ ] بند')[0];
    expect(line?.indent).toBe('  ');
    expect(line?.marker).toBe('*');
    expect(line?.text).toBe('بند');
  });

  it('leaves a plain bullet and a task inside a fence alone', () => {
    expect(findTaskLines('- بند عادي')).toEqual([]);
    expect(findTaskLines('```\n- [ ] داخل كود\n```')).toEqual([]);
  });

  it('starts the next item with the same shape', () => {
    expect(nextTaskLine('  ', '*')).toBe('\n  * [ ] ');
  });
});
