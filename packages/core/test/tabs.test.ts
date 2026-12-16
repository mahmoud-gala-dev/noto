import { describe, expect, it } from 'vitest';
import {
  ClosedTabsStack,
  nextActiveId,
  planCloseOthers,
  planCloseToRight,
  planReorder,
  positionBetween,
  shortcutIndexToId,
  sortTabs,
} from '@noto/core';

const tabs = [
  { id: 'a', position: 'h', pinned: false },
  { id: 'b', position: 'l', pinned: false },
  { id: 'c', position: 'q', pinned: false },
  { id: 'p', position: 'a', pinned: true },
];

describe('tab ordering', () => {
  it('puts pinned tabs first and then sorts by position', () => {
    expect(sortTabs(tabs).map((t) => t.id)).toEqual(['p', 'a', 'b', 'c']);
  });

  it('cycles with wrap-around in both directions', () => {
    expect(nextActiveId(tabs, 'p', 1)).toBe('a');
    expect(nextActiveId(tabs, 'c', 1)).toBe('p');
    expect(nextActiveId(tabs, 'p', -1)).toBe('c');
  });

  it('maps Ctrl+1..8 to a tab and Ctrl+9 to the last one', () => {
    expect(shortcutIndexToId(tabs, 1)).toBe('p');
    expect(shortcutIndexToId(tabs, 2)).toBe('a');
    expect(shortcutIndexToId(tabs, 9)).toBe('c');
  });
});

describe('reordering', () => {
  it('moves a tab between neighbours with one position write', () => {
    const plan = planReorder(tabs, 'c', 1, positionBetween);
    expect(plan).toHaveLength(1);
    expect(plan[0]!.id).toBe('c');
    const next = tabs.map((tab) => (tab.id === 'c' ? { ...tab, position: plan[0]!.position } : tab));
    expect(sortTabs(next).map((t) => t.id)).toEqual(['p', 'c', 'a', 'b']);
  });

  it('moves a tab to the front', () => {
    const plan = planReorder(tabs, 'c', 0, positionBetween);
    const next = tabs.map((tab) => (tab.id === 'c' ? { ...tab, position: plan[0]!.position } : tab));
    expect(sortTabs(next).map((t) => t.id)).toEqual(['p', 'c', 'a', 'b']);
  });

  it('moves a tab to the end', () => {
    const plan = planReorder(tabs, 'b', 3, positionBetween);
    const next = tabs.map((tab) => (tab.id === 'b' ? { ...tab, position: plan[0]!.position } : tab));
    expect(sortTabs(next).map((t) => t.id)).toEqual(['p', 'a', 'c', 'b']);
  });

  it('never lets an unpinned tab jump ahead of a pinned one', () => {
    const plan = planReorder(tabs, 'c', 0, positionBetween);
    const next = tabs.map((tab) => (tab.id === 'c' ? { ...tab, position: plan[0]!.position } : tab));
    expect(sortTabs(next)[0]!.id).toBe('p');
  });

  it('keeps every other key untouched', () => {
    const plan = planReorder(tabs, 'a', 2, positionBetween);
    expect(tabs.filter((t) => t.id !== 'a').map((t) => t.position)).toEqual(['l', 'q', 'a']);
    expect(plan[0]!.position > 'l').toBe(true);
    expect(plan[0]!.position < 'q').toBe(true);
  });
});

describe('closing', () => {
  it('close others keeps the active tab', () => {
    expect(planCloseOthers(tabs, 'b').sort()).toEqual(['a', 'c', 'p']);
  });

  it('close to the right uses visual order, pinned first', () => {
    expect(planCloseToRight(tabs, 'a')).toEqual(['b', 'c']);
    expect(planCloseToRight(tabs, 'c')).toEqual([]);
  });
});

describe('closed tab stack', () => {
  it('reopens the newest first and stays bounded', () => {
    const stack = new ClosedTabsStack(2);
    stack.push({ documentId: '1', title: 'one', position: 'h', pinned: false, editorType: 'plain' });
    stack.push({ documentId: '2', title: 'two', position: 'l', pinned: false, editorType: 'plain' });
    stack.push({ documentId: '3', title: 'three', position: 'q', pinned: false, editorType: 'plain' });
    expect(stack.size).toBe(2);
    expect(stack.pop()?.documentId).toBe('3');
    expect(stack.pop()?.documentId).toBe('2');
    expect(stack.pop()).toBeNull();
  });
});
