import { describe, expect, it } from 'vitest';
import { GROUP_PALETTE, PALETTE_TOKENS, groupColor, groupTabs, nextTabAfterClose } from '@noto/core';

const groups = [
  { id: 'g1', name: 'Work', position: 'h', pinned: false, collapsed: false, colorHex: '#2563eb', colorToken: 'blue', icon: 'briefcase' },
  { id: 'g2', name: 'Pinned group', position: 'q', pinned: true, collapsed: false, colorHex: '#15803d', colorToken: 'green', icon: null },
];
const tabs = [
  { id: 'a', position: 'h', pinned: false, groupId: 'g1' },
  { id: 'b', position: 'l', pinned: false, groupId: 'g1' },
  { id: 'c', position: 'q', pinned: false, groupId: 'g2' },
  { id: 'd', position: 'a', pinned: false, groupId: null },
  { id: 'e', position: 'm', pinned: false, groupId: 'ghost' },
];

describe('grouping', () => {
  it('puts pinned groups first and ungrouped tabs last', () => {
    const buckets = groupTabs(tabs, groups);
    expect(buckets.map((bucket) => bucket.group?.id ?? null)).toEqual(['g2', 'g1', null]);
  });

  it('keeps tabs in position order inside a group', () => {
    const buckets = groupTabs(tabs, groups);
    const work = buckets.find((bucket) => bucket.group?.id === 'g1');
    expect(work?.tabs.map((tab) => tab.id)).toEqual(['a', 'b']);
  });

  it('never drops a tab whose group disappeared', () => {
    const buckets = groupTabs(tabs, groups);
    const loose = buckets.find((bucket) => bucket.group === null);
    expect(loose?.tabs.map((tab) => tab.id).sort()).toEqual(['d', 'e']);
  });

  it('returns one ungrouped bucket when there are no groups', () => {
    const buckets = groupTabs(tabs, []);
    expect(buckets).toHaveLength(1);
    expect(buckets[0]!.group).toBeNull();
    expect(buckets[0]!.tabs).toHaveLength(5);
  });
});

describe('palette', () => {
  it('has the nine spec colours', () => {
    expect(PALETTE_TOKENS).toHaveLength(9);
    expect(Object.keys(GROUP_PALETTE)).toEqual(PALETTE_TOKENS);
  });

  it('resolves a token per theme and falls back for a custom pick', () => {
    expect(groupColor('blue', 'light')).toBe('#2563eb');
    expect(groupColor('blue', 'dark')).toBe('#60a5fa');
    expect(groupColor('custom', 'light', '#123456')).toBe('#123456');
  });
});

describe('closing inside a group', () => {
  it('picks the neighbour that takes over', () => {
    expect(nextTabAfterClose(tabs, 'a')).toBe('b');
    expect(nextTabAfterClose(tabs, 'c')).toBe('e');
    expect(nextTabAfterClose([{ id: 'only', position: 'h', pinned: false }], 'only')).toBeNull();
  });
});
