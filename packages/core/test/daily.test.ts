import { describe, expect, it } from 'vitest';
import { dailyDate, dailyStarter, isDay, sortDaily, type DailyNote } from '../src/daily.js';

describe('the day a note carries', () => {
  it('reads the line the day writes at its top', () => {
    expect(dailyDate('> 2026-12-17\n\n## ما تم اليوم')).toBe('2026-12-17');
  });

  it('says nothing when the note does not name a day', () => {
    expect(dailyDate('نوتة عادية')).toBeNull();
  });
});

describe('sortDaily', () => {
  const notes: DailyNote[] = [
    { id: 'a', title: '١٥ ديسمبر', text: '', date: '2026-12-15', createdAt: 1 },
    { id: 'b', title: '١٧ ديسمبر', text: '', date: '2026-12-17', createdAt: 2 },
    { id: 'c', title: 'من غير تاريخ', text: '', date: null, createdAt: Date.parse('2026-12-16T10:00:00Z') },
  ];

  it('puts the newest day first, and a note without a day where it was made', () => {
    expect(sortDaily(notes).map((note) => note.id)).toEqual(['b', 'c', 'a']);
  });
});

describe('dailyStarter', () => {
  it('starts with the day, a list for today, and one for tomorrow', () => {
    const text = dailyStarter('2026-12-17', null);
    expect(text.split('\n')[0]).toBe('> 2026-12-17');
    expect(text).toContain('## ما تم اليوم');
    expect(text).toContain('## بكرة');
  });

  it('links back to the day before when there is one', () => {
    expect(dailyStarter('2026-12-17', { title: '١٦ ديسمبر ٢٠٢٦', date: '2026-12-16' })).toContain('اليوم اللي فات: ١٦ ديسمبر ٢٠٢٦');
  });
});

describe('isDay', () => {
  it('matches by the day line, or by the title when there is none', () => {
    expect(isDay({ id: 'a', title: 'أي حاجة', text: '', date: '2026-12-17', createdAt: 0 }, '2026-12-17')).toBe(true);
    expect(isDay({ id: 'a', title: 'يوم 2026-12-17', text: '', date: null, createdAt: 0 }, '2026-12-17')).toBe(true);
    expect(isDay({ id: 'a', title: 'يوم تاني', text: '', date: '2026-12-16', createdAt: 0 }, '2026-12-17')).toBe(false);
  });
});
