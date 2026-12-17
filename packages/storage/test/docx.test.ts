import { describe, expect, it } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { docxFileName, inlineRuns, markdownToDocx, markdownToParagraphs, withoutLeadingTitle } from '../../../apps/web/src/docx.js';

describe('inlineRuns', () => {
  it('reads bold, italic and code out of one line', () => {
    expect(inlineRuns('عادي **غامق** و *مائل* و `كود`')).toEqual([
      { text: 'عادي ' },
      { text: 'غامق', bold: true },
      { text: ' و ' },
      { text: 'مائل', italic: true },
      { text: ' و ' },
      { text: 'كود', code: true },
    ]);
  });
});

describe('markdownToParagraphs', () => {
  it('turns headings into the styles Word knows', () => {
    const [first] = markdownToParagraphs('# عنوان');
    expect(first).toContain('w:pStyle w:val="Heading1"');
  });

  it('marks an Arabic paragraph right to left', () => {
    const [first] = markdownToParagraphs('فقرة عربية');
    expect(first).toContain('<w:bidi/>');
    expect(first).toContain('<w:rtl/>');
  });

  it('keeps a code block as code, not as paragraphs of text', () => {
    const paragraphs = markdownToParagraphs('```\nconst a = 1;\n```');
    expect(paragraphs).toHaveLength(1);
    expect(paragraphs[0]).toContain('w:pStyle w:val="Code"');
    expect(paragraphs[0]).toContain('const a = 1;');
  });

  it('draws a checkbox for a task line', () => {
    expect(markdownToParagraphs('- [x] خلصت')[0]).toContain('☑');
  });
});

describe('markdownToDocx', () => {
  it('is a zip with the parts Word needs', () => {
    const bytes = markdownToDocx('نوتة', '# عنوان\n\nفقرة');
    const files = unzipSync(bytes);
    expect(Object.keys(files).sort()).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'word/_rels/document.xml.rels',
      'word/document.xml',
      'word/styles.xml',
    ]);
    const document = strFromU8(files['word/document.xml'] as Uint8Array);
    expect(document).toContain('عنوان');
    expect(document).toContain('فقرة');
    expect(document).toContain('<w:bidi/>');
  });

  it('escapes what a note says, so the file stays valid XML', () => {
    const files = unzipSync(markdownToDocx('t', 'a < b & c'));
    const document = strFromU8(files['word/document.xml'] as Uint8Array);
    expect(document).toContain('a &lt; b &amp; c');
  });

  it('drops a first heading that only repeats the title', () => {
    expect(withoutLeadingTitle('تقرير', '# تقرير\n\nنص').trim()).toBe('نص');
    expect(withoutLeadingTitle('تقرير', '# عنوان تاني\n\nنص')).toBe('# عنوان تاني\n\nنص');
  });

  it('names the file after the note', () => {
    expect(docxFileName('تقرير: 17/12')).toBe('تقرير 17 12.docx');
    expect(docxFileName('   ')).toBe('noto.docx');
  });
});
