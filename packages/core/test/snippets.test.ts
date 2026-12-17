import { describe, expect, it } from 'vitest';
import { filterSnippets, parseSnippets, readFenceInfo, snippetLanguages, type Snippet } from '../src/snippets.js';

describe('readFenceInfo', () => {
  it('takes the language from the first word', () => {
    expect(readFenceInfo('ts').language).toBe('ts');
  });

  it('reads tags after tags:, in a list or one by one', () => {
    expect(readFenceInfo('js tags:api,net').tags).toEqual(['api', 'net']);
    expect(readFenceInfo('css #design #ui').tags).toEqual(['design', 'ui']);
  });

  it('keeps the language out of the tags', () => {
    const info = readFenceInfo('python tags:ocr');
    expect([info.language, info.tags]).toEqual(['python', ['ocr']]);
  });
});

describe('parseSnippets', () => {
  const text = ['# نوتة', '```ts tags:api', 'const a = 1;', '```', 'نص', '~~~sql', 'select 1;', '~~~'].join('\n');

  it('finds every fenced block with its language, tags and line', () => {
    const snippets = parseSnippets(text);
    expect(snippets.map((snippet) => [snippet.language, snippet.code, snippet.line])).toEqual([
      ['ts', 'const a = 1;', 2],
      ['sql', 'select 1;', 6],
    ]);
    expect(snippets[0].tags).toEqual(['api']);
  });

  it('leaves an unclosed block out of the way it would break the note', () => {
    expect(parseSnippets('```js\nconst a = 1;').map((snippet) => snippet.code)).toEqual(['const a = 1;']);
  });

  it('keeps a nested fence as code', () => {
    const nested = '````md\n```js\nx\n```\n````';
    expect(parseSnippets(nested).map((snippet) => snippet.code)).toEqual(['```js\nx\n```']);
  });
});

describe('filterSnippets', () => {
  const base: Snippet[] = [
    { noteId: 'a', noteTitle: 'العقد', language: 'ts', tags: ['api'], code: 'fetch()', line: 1, offset: 0 },
    { noteId: 'b', noteTitle: 'الفواتير', language: 'sql', tags: ['money'], code: 'select 1', line: 1, offset: 0 },
  ];

  it('matches a language, a tag, a title or the code', () => {
    expect(filterSnippets(base, 'ts')).toHaveLength(1);
    expect(filterSnippets(base, 'money')).toHaveLength(1);
    expect(filterSnippets(base, 'العقد')).toHaveLength(1);
    expect(filterSnippets(base, 'select')).toHaveLength(1);
    expect(filterSnippets(base, '')).toHaveLength(2);
  });

  it('lists the languages once each', () => {
    expect(snippetLanguages(base)).toEqual(['sql', 'ts']);
  });
});
