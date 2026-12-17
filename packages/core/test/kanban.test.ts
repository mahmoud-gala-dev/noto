import { describe, expect, it } from 'vitest';
import { columnCards, kanbanCards, nextState, setCardState } from '../src/kanban.js';

const note = ['## شغل', '- [ ] مفتوح', '- [/] شغال عليه', '- [x] خلص', '```', '- [ ] جوه كود', '```'].join('\n');

describe('kanbanCards', () => {
  it('reads the three states from the mark in the box', () => {
    expect(kanbanCards(note).map((card) => [card.text, card.state])).toEqual([
      ['مفتوح', 'open'],
      ['شغال عليه', 'doing'],
      ['خلص', 'done'],
    ]);
  });

  it('leaves what a code block holds alone', () => {
    expect(kanbanCards(note).some((card) => card.text === 'جوه كود')).toBe(false);
  });

  it('knows which line and which character it is talking about', () => {
    const card = kanbanCards(note)[1];
    expect(note.slice(card.markOffset, card.markOffset + 1)).toBe('/');
    expect(card.line).toBe(3);
  });
});

describe('setCardState', () => {
  it('changes the one character and leaves the rest of the note as it was', () => {
    const card = kanbanCards(note)[0];
    const moved = setCardState(note, card, 'doing');
    expect(moved.split('\n')[1]).toBe('- [/] مفتوح');
    expect(moved.split('\n').length).toBe(note.split('\n').length);
    expect(moved).toContain('- [/] شغال عليه');
  });

  it('can send a card back to open', () => {
    const card = kanbanCards(note)[2];
    expect(setCardState(note, card, 'open').split('\n')[3]).toBe('- [ ] خلص');
  });
});

describe('nextState and the columns', () => {
  it('cycles open, doing, done, open', () => {
    expect([nextState('open'), nextState('doing'), nextState('done')]).toEqual(['doing', 'done', 'open']);
  });

  it('puts every card in its own column', () => {
    const cards = kanbanCards(note);
    expect(columnCards(cards, 'doing').map((card) => card.text)).toEqual(['شغال عليه']);
  });
});
