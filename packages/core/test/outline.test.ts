import { describe, expect, it } from 'vitest';
import { parseOutline } from '../src/outline.js';

describe('parseOutline', () => {
  it('reads the levels and the text of every heading', () => {
    const outline = parseOutline('# خطة\n\n## المهام\n### الغد\n');
    expect(outline.map((heading) => [heading.level, heading.text])).toEqual([
      [1, 'خطة'],
      [2, 'المهام'],
      [3, 'الغد'],
    ]);
  });

  it('points at where each heading starts', () => {
    const text = '# واحد\nنص\n## اتنين';
    const outline = parseOutline(text);
    expect(text.slice(outline[0].offset)).toContain('# واحد');
    expect(text.slice(outline[1].offset)).toBe('## اتنين');
  });

  it('leaves out the hashes a code block holds', () => {
    const text = '# عنوان\n```bash\n# مش عنوان\n```\n## عنوان تاني';
    expect(parseOutline(text).map((heading) => heading.text)).toEqual(['عنوان', 'عنوان تاني']);
  });

  it('drops closing hashes and empty headings', () => {
    expect(parseOutline('## مهم ##\n#\n#   ').map((heading) => heading.text)).toEqual(['مهم']);
  });
});
