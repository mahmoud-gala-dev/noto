import { describe, expect, it } from 'vitest';
import { findMatches, foldForSearch, makeSnippet, rankResults, searchNotes } from '@noto/core';

describe('folding text for search', () => {
  it('drops the short vowels and the tatweel', () => {
    expect(foldForSearch('مَحْمُود').text).toBe('محمود');
    expect(foldForSearch('مـــحمود').text).toBe('محمود');
  });

  it('gives one shape to the alef, the ya and the ta marbuta', () => {
    expect(foldForSearch('أحمد').text).toBe(foldForSearch('احمد').text);
    expect(foldForSearch('إبراهيم').text).toBe(foldForSearch('ابراهيم').text);
    expect(foldForSearch('آية').text).toBe(foldForSearch('ايه').text);
    expect(foldForSearch('مصطفى').text).toBe(foldForSearch('مصطفي').text);
    expect(foldForSearch('مدرسة').text).toBe(foldForSearch('مدرسه').text);
  });

  it('lower-cases Latin text', () => {
    expect(foldForSearch('Invoice TOTAL').text).toBe('invoice total');
  });

  it('keeps a way back to the offset it came from', () => {
    const folded = foldForSearch('مَحْمُود');
    expect(folded.text.length).toBe(5);
    expect(folded.map).toEqual([0, 2, 4, 6, 7]);
  });
});

describe('finding a word', () => {
  const text = 'كتب أحمد التقرير في ١٢ ديسمبر. التقْرير مكتوب بالعربي، وتقرير آخر بالإنجليزي: Report.';

  it('finds every form of the word, marks and all', () => {
    const matches = findMatches(text, 'تقرير');
    expect(matches.length).toBe(3);
    expect(text.slice(matches[0]?.start, matches[0]?.end)).toBe('تقرير');
    expect(text.slice(matches[1]?.start, matches[1]?.end)).toBe('تقْرير');
    expect(text.slice(matches[2]?.start, matches[2]?.end)).toBe('تقرير');
  });

  it('finds a word written with a hamza when the query has a bare alef', () => {
    const matches = findMatches(text, 'احمد');
    expect(matches).toHaveLength(1);
    expect(text.slice(matches[0]?.start, matches[0]?.end)).toBe('أحمد');
  });

  it('ignores case in Latin text and matches inside a word', () => {
    expect(findMatches(text, 'report')).toHaveLength(1);
    expect(findMatches(text, 'REPORT')).toHaveLength(1);
  });

  it('finds nothing for an empty query', () => {
    expect(findMatches(text, '')).toEqual([]);
    expect(findMatches(text, '   ')).toEqual([]);
  });
});

describe('a result snippet', () => {
  it('keeps the hit whole and puts the words around it in one line', () => {
    const text = 'سطر أول\nكتب أحمد التقرير في ديسمبر\nسطر أخير';
    const [match] = findMatches(text, 'التقرير');
    const snippet = makeSnippet(text, match!);
    expect(snippet.match).toBe('التقرير');
    expect(snippet.before).not.toContain('\n');
    expect(snippet.after).not.toContain('\n');
    expect(`${snippet.before}${snippet.match}${snippet.after}`).toContain('كتب أحمد التقرير');
  });
});

describe('searching every note', () => {
  const notes = [
    { id: 'a', title: 'تقرير ديسمبر', text: 'نص بلا الكلمة' },
    { id: 'b', title: 'ملاحظات', text: 'فيه تقرير وفيه تقرير تاني' },
    { id: 'c', title: 'أخرى', text: 'مفيش' },
  ];

  it('returns only the notes that hold the word, with their hits', () => {
    const results = searchNotes(notes, 'تقرير');
    expect(results.map((result) => result.noteId)).toEqual(['a', 'b']);
    expect(results[0]?.titleMatch).toBe(true);
    expect(results[0]?.matches).toHaveLength(0);
    expect(results[1]?.matches).toHaveLength(2);
  });

  it('puts a title hit before a body hit', () => {
    const ranked = rankResults(searchNotes(notes, 'تقرير'), 'تقرير');
    expect(ranked[0]?.noteId).toBe('a');
  });
});
