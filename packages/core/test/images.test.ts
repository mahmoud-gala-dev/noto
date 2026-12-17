import { describe, expect, it } from 'vitest';
import { imageMarkdown, IMAGE_REFERENCE, parseImageMeta, withImageMeta } from '@noto/core';
import { markdownToRich, richToMarkdown } from '@noto/core';

const ID = 'ab12cd34ef56gh78ij90';

describe('an image reference', () => {
  it('reads a plain reference as an image at its natural width', () => {
    const match = IMAGE_REFERENCE.exec(`![لقطة](attachment:${ID})`);
    expect(match?.[1]).toBe('لقطة');
    expect(match?.[2]).toBe(ID);
    expect(parseImageMeta(match?.[3])).toEqual({ width: null, align: null });
  });

  it('reads the size and the alignment out of the title', () => {
    const match = IMAGE_REFERENCE.exec(`![x](attachment:${ID} "w=50 align=center")`);
    expect(parseImageMeta(match?.[3])).toEqual({ width: 50, align: 'center' });
  });

  it('writes them back into the reference', () => {
    expect(imageMarkdown('x', ID, { width: 75, align: 'end' })).toBe(
      `![x](attachment:${ID} "w=75 align=end")`,
    );
    expect(imageMarkdown('x', ID, { width: null, align: null })).toBe(`![x](attachment:${ID})`);
  });

  it('changes one setting and keeps the other', () => {
    const line = `![x](attachment:${ID} "w=50 align=center")`;
    expect(withImageMeta(line, { width: 25 })).toBe(`![x](attachment:${ID} "w=25 align=center")`);
    expect(withImageMeta(line, { align: 'start' })).toBe(`![x](attachment:${ID} "w=50 align=start")`);
  });

  it('survives the trip through the rich view', () => {
    const markdown = `![لقطة](attachment:${ID} "w=50 align=center")`;
    const rich = markdownToRich(markdown);
    expect(rich.content[0]?.attrs).toMatchObject({ width: 50, align: 'center' });
    expect(richToMarkdown(rich)).toBe(markdown);
  });
});
