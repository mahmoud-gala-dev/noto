import { describe, expect, it } from 'vitest';
import { fillPrompt, filterPrompts, promptVariables } from '../src/prompts.js';

describe('promptVariables', () => {
  it('reads every variable once, in the order it appears', () => {
    expect(promptVariables('اكتب {{موضوع}} لـ {{ الجمهور }} وبعدين {{موضوع}}')).toEqual(['موضوع', 'الجمهور']);
  });

  it('says a prompt has none when it has none', () => {
    expect(promptVariables('برومبت جاهز')).toEqual([]);
  });
});

describe('fillPrompt', () => {
  it('fills what it has and leaves the rest as written', () => {
    expect(fillPrompt('{{a}} و {{b}}', { a: 'واحد' })).toBe('واحد و {{b}}');
  });

  it('treats an empty answer as not filled', () => {
    expect(fillPrompt('{{a}}', { a: '   ' })).toBe('{{a}}');
  });
});

describe('filterPrompts', () => {
  const prompts = [
    { noteId: '1', title: 'تلخيص اجتماع', text: 'لخص {{النص}}' },
    { noteId: '2', title: 'إيميل عميل', text: 'اكتب رد مهذب' },
  ];

  it('matches the title or the text', () => {
    expect(filterPrompts(prompts, 'اجتماع')).toHaveLength(1);
    expect(filterPrompts(prompts, 'مهذب')).toHaveLength(1);
    expect(filterPrompts(prompts, '')).toHaveLength(2);
  });
});
