import { describe, expect, it } from 'vitest';
import { cleanMarkdown } from '../src/cleanup.js';

describe('cleanMarkdown', () => {
  it('turns chat bullets into list markers and keeps the words', () => {
    const { text, changes } = cleanMarkdown('• أول حاجة\n• تاني حاجة');
    expect(text).toBe('- أول حاجة\n- تاني حاجة');
    expect(changes).toContain('bullets');
  });

  it('turns curly quotes straight, as the notes are written', () => {
    expect(cleanMarkdown('قال “تمام” ومشي…').text).toBe('قال "تمام" ومشي...');
  });

  it('drops the invisible marks a chat window leaves', () => {
    const dirty = 'نص\u200Bفيه\u200Fعلامات';
    expect(cleanMarkdown(dirty).text).toBe('نصفيهعلامات');
  });

  it('unescapes what only needed escaping elsewhere', () => {
    expect(cleanMarkdown('\\*مهم\\* و \\_كده\\_').text).toBe('*مهم* و _كده_');
  });

  it('closes the gap of four blank lines and trailing spaces', () => {
    expect(cleanMarkdown('أ   \n\n\n\nب').text).toBe('أ\n\nب');
  });

  it('leaves a clean note exactly as it is', () => {
    const clean = '# عنوان\n\n- بند\n- بند تاني\n';
    const result = cleanMarkdown(clean);
    expect(result.text).toBe(clean);
    expect(result.changes).toEqual([]);
  });

  it('never loses a line of text', () => {
    const messy = '• بند “واحد”\n\n\n\n• بند \\*اتنين\\*';
    const result = cleanMarkdown(messy);
    expect(result.text).toContain('بند "واحد"');
    expect(result.text).toContain('بند *اتنين*');
  });
});
