import { describe, expect, it } from 'vitest';
import { fitRichDocument, markdownToRich, richSwitchWarnings, richToMarkdown } from '@noto/core';

describe('markdown to rich', () => {
  it('parses headings, paragraphs and inline marks', () => {
    const doc = markdownToRich('# Title\n\nSome **bold** and *italic* and `code`.');
    expect(doc.content[0]?.type).toBe('heading');
    expect(doc.content[0]?.attrs?.level).toBe(1);
    const paragraph = doc.content[1];
    expect(paragraph?.type).toBe('paragraph');
    const marks = (paragraph?.content ?? []).flatMap((node) => (node.marks ?? []).map((mark) => mark.type));
    expect(marks).toEqual(['bold', 'italic', 'code']);
  });

  it('parses lists, quotes and code fences with a language', () => {
    const doc = markdownToRich('- one\n- two\n\n> quoted\n\n```ts\nconst a = 1;\n```');
    expect(doc.content.map((node) => node.type)).toEqual(['bulletList', 'blockquote', 'codeBlock']);
    expect(doc.content[2]?.attrs?.language).toBe('ts');
    expect(doc.content[2]?.content?.[0]?.text).toBe('const a = 1;');
  });

  it('keeps a link as a link mark', () => {
    const doc = markdownToRich('see [the docs](https://example.com/x)');
    const marks = doc.content[0]?.content?.flatMap((node) => node.marks ?? []) ?? [];
    expect(marks[0]).toEqual({ type: 'link', attrs: { href: 'https://example.com/x' } });
  });

  it('never returns an empty document', () => {
    expect(markdownToRich('').content).toHaveLength(1);
  });
});

describe('rich to markdown', () => {
  it('round-trips the supported subset', () => {
    const source = '# Title\n\nSome **bold** text.\n\n- one\n- two';
    const markdown = richToMarkdown(markdownToRich(source));
    expect(markdown).toBe(source);
  });

  it('writes code blocks with their language', () => {
    const markdown = richToMarkdown(markdownToRich('```js\nlet x = 1;\n```'));
    expect(markdown).toContain('```js');
    expect(markdown).toContain('let x = 1;');
  });

  it('escapes text that would otherwise become markdown', () => {
    const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a *b* [c]' }] }] };
    expect(richToMarkdown(doc)).toBe('a \\*b\\* \\[c\\]');
  });

  it('leaves an unsupported node as its text instead of dropping it', () => {
    const doc = {
      type: 'doc',
      content: [{ type: 'unknownThing', content: [{ type: 'text', text: 'keep me' }] }],
    };
    expect(richToMarkdown(doc)).toBe('keep me');
  });
});

describe('switch warnings', () => {
  it('says nothing for text the rich editor represents exactly', () => {
    expect(richSwitchWarnings('# Title\n\nSome **bold** text.\n\n- one\n- two')).toEqual([]);
    expect(richSwitchWarnings('plain words\n\nsecond paragraph')).toEqual([]);
  });

  it('names each construct the rich schema cannot hold', () => {
    expect(richSwitchWarnings('#### Deep')).toEqual(['heading']);
    expect(richSwitchWarnings('![shot](./a.png)')).toEqual(['image']);
    // The editor's own attachment images and video links survive the switch.
    expect(richSwitchWarnings('![shot](attachment:01J8ZQ4T7K9V2M3N4P5Q6R7S8T)')).toEqual([]);
    expect(richSwitchWarnings('[youtube](https://www.youtube.com/watch?v=dQw4w9WgXcQ)')).toEqual([]);
    expect(richSwitchWarnings('- [ ] todo')).toEqual(['task']);
    expect(richSwitchWarnings('- one\n  - nested')).toEqual(['nestedList']);
    // Tables are a real node in the rich schema now, so the switch keeps them.
    expect(richSwitchWarnings('| a | b |\n| --- | --- |\n| 1 | 2 |')).toEqual([]);
  });

  it('reports every reason at once, in a stable order', () => {
    const text = '#### Deep\n\n| a | b |\n| --- | --- |\n\n![x](./x.png)\n\n- [ ] todo\n- a\n  - b';
    expect(richSwitchWarnings(text)).toEqual(['heading', 'image', 'task', 'nestedList']);
  });
});

describe('fitting a document to the rich schema', () => {
  it('clamps heading levels to the three the editor offers', () => {
    const fitted = fitRichDocument(markdownToRich('#### Deep'));
    expect(fitted.content[0]?.attrs?.level).toBe(3);
    expect(richToMarkdown(fitted)).toBe('### Deep');
  });

  it('keeps the media nodes the editor renders', () => {
    const doc = {
      type: 'doc' as const,
      content: [
        { type: 'image' as const, attrs: { attachmentId: '01J8ZQ4T7K9V2M3N4P5Q6R7S8T', alt: 'shot' } },
        { type: 'youtube' as const, attrs: { videoId: 'dQw4w9WgXcQ', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' } },
      ],
    };
    const fitted = fitRichDocument(doc);
    expect(fitted.content.map((node) => node.type)).toEqual(['image', 'youtube']);
  });

  it('keeps an unknown block as a paragraph instead of dropping its text', () => {
    const doc = { type: 'doc' as const, content: [{ type: 'figure', content: [{ type: 'text' as const, text: 'cell' }] }] };
    const fitted = fitRichDocument(doc);
    expect(fitted.content[0]?.type).toBe('paragraph');
    expect(richToMarkdown(fitted)).toBe('cell');
  });

  it('leaves a supported document untouched', () => {
    const doc = markdownToRich('# Title\n\n- one\n- two');
    expect(fitRichDocument(doc)).toEqual(doc);
  });
});

describe('images and video in the bridge', () => {
  it('keeps an image as a reference to its attachment, never as a blob url', () => {
    const doc = {
      type: 'doc' as const,
      content: [{ type: 'image', attrs: { attachmentId: '01J8ZQ4T7K9V2M3N4P5Q6R7S8T', alt: 'shot', src: 'blob:http://localhost/abc' } }],
    };
    expect(richToMarkdown(doc)).toBe('![shot](attachment:01J8ZQ4T7K9V2M3N4P5Q6R7S8T)');
    const back = markdownToRich('![shot](attachment:01J8ZQ4T7K9V2M3N4P5Q6R7S8T)');
    expect(back.content[0]?.type).toBe('image');
    expect(back.content[0]?.attrs?.attachmentId).toBe('01J8ZQ4T7K9V2M3N4P5Q6R7S8T');
    expect(back.content[0]?.attrs?.alt).toBe('shot');
  });

  it('keeps a video as its watch address, and parses it back to a video node', () => {
    const doc = {
      type: 'doc' as const,
      content: [{ type: 'youtube', attrs: { videoId: 'dQw4w9WgXcQ', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' } }],
    };
    expect(richToMarkdown(doc)).toBe('[youtube](https://www.youtube.com/watch?v=dQw4w9WgXcQ)');
    const back = markdownToRich('[youtube](https://www.youtube.com/watch?v=dQw4w9WgXcQ)');
    expect(back.content[0]?.type).toBe('youtube');
  });
});

describe('tables in the bridge', () => {
  const markdown = '| الشركة | الحالة |\n| --- | --- |\n| Lipton | مكتمل |';

  it('reads a table as table nodes with a header row', () => {
    const doc = markdownToRich(markdown);
    const table = doc.content[0];
    expect(table?.type).toBe('table');
    expect(table?.content?.map((row) => row.type)).toEqual(['tableRow', 'tableRow']);
    expect(table?.content?.[0]?.content?.map((cell) => cell.type)).toEqual(['tableHeader', 'tableHeader']);
    expect(table?.content?.[1]?.content?.map((cell) => cell.type)).toEqual(['tableCell', 'tableCell']);
  });

  it('writes the table back as the same markdown, header divider included', () => {
    expect(richToMarkdown(markdownToRich(markdown))).toBe(markdown);
  });

  it('keeps an escaped pipe inside a cell', () => {
    const text = '| a | b |\n| --- | --- |\n| x \\| y | z |';
    const back = richToMarkdown(markdownToRich(text));
    expect(back).toBe(text);
  });

  it('pads a short row so the document stays a valid table', () => {
    const doc = markdownToRich('| a | b |\n| --- | --- |\n| only |');
    expect(richToMarkdown(doc)).toBe('| a | b |\n| --- | --- |\n| only |  |');
  });

  it('leaves a line with a pipe but no divider as ordinary text', () => {
    const doc = markdownToRich('a | b');
    expect(doc.content[0]?.type).toBe('paragraph');
  });

  it('fits a table cell that holds bare text into a paragraph', () => {
    const doc = {
      type: 'doc' as const,
      content: [
        {
          type: 'table',
          content: [
            { type: 'tableRow', content: [{ type: 'tableHeader', content: [{ type: 'text' as const, text: 'h' }] }] },
          ],
        },
      ],
    };
    const fitted = fitRichDocument(doc);
    const cell = fitted.content[0]?.content?.[0]?.content?.[0];
    expect(cell?.content?.[0]?.type).toBe('paragraph');
    expect(richToMarkdown(fitted)).toBe('| h |\n| --- |');
  });
});
