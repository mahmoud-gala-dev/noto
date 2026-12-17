import { describe, expect, it } from 'vitest';
import { CommandRegistry, menuItemIds } from '@noto/core';
import type { TabCommandContext } from '@noto/core';

const tabCtx = (over: Partial<TabCommandContext> = {}): TabCommandContext => ({
  tabId: 't1',
  documentId: 'd1',
  groupId: null,
  pinned: false,
  dirty: false,
  ...over,
});

const build = () => {
  const runs: string[] = [];
  const registry = new CommandRegistry()
    .register({
      id: 'tab.close',
      scope: 'tab',
      titleKey: 'action.closeTab',
      enabled: () => true,
      run: () => { runs.push('close'); },
    })
    .register({
      id: 'tab.closeOthers',
      scope: 'tab',
      titleKey: 'action.closeOthers',
      enabled: (ctx) => ctx.tabId !== '',
      disabledReason: () => 'no tab',
      run: () => { runs.push('closeOthers'); },
    })
    .register({
      id: 'tab.pin',
      scope: 'tab',
      titleKey: 'action.pin',
      enabled: () => true,
      run: () => { runs.push('pin'); },
    });
  return { registry, runs };
};

describe('command registry', () => {
  it('refuses a duplicate id', () => {
    const { registry } = build();
    expect(() =>
      registry.register({ id: 'tab.close', scope: 'tab', titleKey: 'x', enabled: () => true, run: () => undefined }),
    ).toThrow(/duplicate/);
  });

  it('resolves a menu with disabled entries kept and explained', () => {
    const { registry } = build();
    const items = registry.menu('tab', tabCtx({ tabId: '' }));
    expect(items.map((item) => item.id)).toEqual(['tab.close', 'tab.closeOthers', 'tab.pin']);
    expect(items[1]!.disabled).toBe(true);
    expect(items[1]!.disabledReason).toBe('no tab');
  });

  it('runs a command only when it is enabled', () => {
    const { registry, runs } = build();
    registry.run('tab.closeOthers', tabCtx({ tabId: '' }));
    expect(runs).toEqual([]);
    registry.run('tab.closeOthers', tabCtx());
    expect(runs).toEqual(['closeOthers']);
  });

  it('exposes only enabled leaf ids for keyboard navigation', () => {
    const { registry } = build();
    const items = registry.menu('tab', tabCtx({ tabId: '' }));
    expect(menuItemIds(items)).toEqual(['tab.close', 'tab.pin']);
  });

  it('resolves submenus against the same context', () => {
    const registry = new CommandRegistry()
      .register({ id: 'a', scope: 'tab', titleKey: 'a', enabled: () => true, run: () => undefined, children: () => ['b'] })
      .register({ id: 'b', scope: 'tab', titleKey: 'b', enabled: () => true, run: () => undefined });
    const [item] = registry.menu('tab', tabCtx());
    expect(item?.children.map((child) => child.id)).toEqual(['b']);
  });
});

describe('a menu with groups', () => {
  const editorCtx = (over: Record<string, unknown> = {}) => ({
    documentId: 'd1',
    editorType: 'plain' as const,
    canUndo: true,
    canRedo: true,
    hasSelection: false,
    inTable: false,
    ...over,
  });

  const grouped = () =>
    new CommandRegistry()
      .register({ id: 'menu.table', scope: 'editor', titleKey: 'menu.group.table', enabled: () => true, run: () => undefined })
      .register({ id: 'table.add', scope: 'editor', group: 'menu.table', titleKey: 'add', enabled: () => true, run: () => undefined })
      .register({
        id: 'table.row',
        scope: 'editor',
        group: 'menu.table',
        titleKey: 'row',
        enabled: (ctx) => ctx.inTable,
        disabledReason: () => 'not in a table',
        run: () => undefined,
      })
      .register({ id: 'editor.undo', scope: 'editor', titleKey: 'undo', enabled: () => true, run: () => undefined });

  it('keeps a grouped command out of the top level and inside its group', () => {
    const items = grouped().menu('editor', editorCtx());
    expect(items.map((item) => item.id)).toEqual(['menu.table', 'editor.undo']);
    expect(items[0]?.children.map((child) => child.id)).toEqual(['table.add', 'table.row']);
  });

  it('still disables a grouped command by the same rule as before', () => {
    const [group] = grouped().menu('editor', editorCtx());
    expect(group?.children[1]?.disabled).toBe(true);
    expect(group?.children[1]?.disabledReason).toBe('not in a table');
    const [inTable] = grouped().menu('editor', editorCtx({ inTable: true }));
    expect(inTable?.children[1]?.disabled).toBe(false);
  });
});
