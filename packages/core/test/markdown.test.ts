import { describe, expect, it } from 'vitest';
import { markdownToRich, richToMarkdown } from '@noto/core';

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
