import { describe, expect, it } from 'vitest';
import { buildAchievementReport, doneItems, groupDone, projectNames, projectOf, todayTemplate } from '../src/projects.js';

describe('the project tag', () => {
  it('reads one note and lists every project once', () => {
    const map = { a: 'موقع الشركة', b: 'التطبيق', c: 'موقع الشركة', d: '  ' };
    expect(projectOf(map, 'a')).toBe('موقع الشركة');
    expect(projectOf(map, 'd')).toBe('');
    expect(projectNames(map)).toEqual(['التطبيق', 'موقع الشركة']);
  });
});

describe('doneItems', () => {
  it('reads the ticked lines and leaves the open ones', () => {
    expect(doneItems('- [x] خلصت\n- [ ] لسه\n* [X] كمان')).toEqual(['خلصت', 'كمان']);
  });

  it('ignores what a code block holds', () => {
    expect(doneItems('```\n- [x] مش مهمة\n```\n- [x] مهمة')).toEqual(['مهمة']);
  });
});

describe('the achievement report', () => {
  const notes = [
    { id: 'a', title: 'شغل النهاردة', text: '- [x] راجعت التصميم\n- [ ] لسه' },
    { id: 'b', title: 'التطبيق', text: '- [x] صلحت اللوجين' },
    { id: 'c', title: 'من غير مشروع', text: '- [x] كلمت المورد' },
  ];
  const projects = { a: 'موقع الشركة', b: 'التطبيق' };

  it('groups the ticked items under their project, untagged last', () => {
    const groups = groupDone(notes, projects, 'بدون مشروع');
    expect(groups.map((group) => [group.project, group.items.map((item) => item.text)])).toEqual([
      ['التطبيق', ['صلحت اللوجين']],
      ['موقع الشركة', ['راجعت التصميم']],
      ['بدون مشروع', ['كلمت المورد']],
    ]);
  });

  it('writes the report as markdown with the day at the top', () => {
    const report = buildAchievementReport(notes, projects, { dateLabel: 'ما تم اليوم — 2026-12-17', untagged: 'بدون مشروع' });
    expect(report.total).toBe(3);
    expect(report.markdown.split('\n').slice(0, 5)).toEqual([
      '# ما تم اليوم — 2026-12-17',
      '',
      '## التطبيق',
      '',
      '- صلحت اللوجين',
    ]);
  });

  it('says plainly when nothing is ticked', () => {
    const report = buildAchievementReport([], {}, { dateLabel: 'النهاردة', untagged: 'بدون مشروع' });
    expect(report.total).toBe(0);
    expect(report.markdown).toContain('ما فيش حاجة متعلمة خلاص النهاردة.');
  });
});

describe('the day template', () => {
  it('gives one line per project, and a line when there is none', () => {
    expect(todayTemplate(['أ', 'ب']).split('\n')).toContain('- [ ] [أ] ');
    expect(todayTemplate([]).split('\n')).toContain('- [ ] ');
  });
});
