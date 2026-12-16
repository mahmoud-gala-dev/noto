export interface TabLike {
  id: string;
  position: string;
  pinned: boolean;
}

const byPosition = (a: TabLike, b: TabLike): number =>
  a.position < b.position ? -1 : a.position > b.position ? 1 : 0;

/** Pinned tabs first, then position. The only ordering the UI ever uses. */
export function sortTabs<T extends TabLike>(tabs: readonly T[]): T[] {
  return [...tabs].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return byPosition(a, b);
  });
}

/** Ctrl+Tab / Ctrl+Shift+Tab, wrapping at both ends. */
export function nextActiveId<T extends TabLike>(
  tabs: readonly T[],
  activeId: string | null,
  delta: number,
): string | null {
  if (tabs.length === 0) return null;
  const ordered = sortTabs(tabs);
  const index = ordered.findIndex((tab) => tab.id === activeId);
  if (index === -1) return ordered[0]?.id ?? null;
  const next = (index + delta + ordered.length * 10) % ordered.length;
  return ordered[next]?.id ?? null;
}

/** Ctrl+1..Ctrl+9, where 9 means "the last tab". */
export function shortcutIndexToId<T extends TabLike>(tabs: readonly T[], index1Based: number): string | null {
  const ordered = sortTabs(tabs);
  if (ordered.length === 0) return null;
  if (index1Based >= 9) return ordered[ordered.length - 1]?.id ?? null;
  return ordered[index1Based - 1]?.id ?? null;
}

export interface ReorderPlan {
  id: string;
  position: string;
}

/**
 * Moves one tab to a visual index and returns the single position write that
 * achieves it. Neighbours keep their keys, so one drag is one row update.
 */
export function planReorder<T extends TabLike>(
  tabs: readonly T[],
  movingId: string,
  targetIndex: number,
  makeBetween: (before: string | null, after: string | null) => string,
): ReorderPlan[] {
  const ordered = sortTabs(tabs);
  const moving = ordered.find((tab) => tab.id === movingId);
  if (!moving) return [];
  const rest = ordered.filter((tab) => tab.id !== movingId);
  const index = Math.max(0, Math.min(targetIndex, rest.length));
  const before = rest[index - 1]?.position ?? null;
  const after = rest[index]?.position ?? null;
  if (before !== null && after !== null && before >= after) return [];
  return [{ id: movingId, position: makeBetween(before, after) }];
}

/** Ids closed by "close other tabs": everything except the active tab. */
export function planCloseOthers<T extends TabLike>(tabs: readonly T[], activeId: string): string[] {
  return tabs.filter((tab) => tab.id !== activeId).map((tab) => tab.id);
}

/** Ids closed by "close tabs to the right", in visual order. */
export function planCloseToRight<T extends TabLike>(tabs: readonly T[], activeId: string): string[] {
  const ordered = sortTabs(tabs);
  const index = ordered.findIndex((tab) => tab.id === activeId);
  if (index === -1) return [];
  return ordered.slice(index + 1).map((tab) => tab.id);
}

export interface ClosedTabRecord {
  documentId: string;
  title: string;
  position: string;
  pinned: boolean;
  editorType: string;
}

/** Recently closed stack, newest first, bounded so it cannot grow forever. */
export class ClosedTabsStack {
  private readonly items: ClosedTabRecord[] = [];

  constructor(private readonly limit = 25) {}

  push(record: ClosedTabRecord): void {
    this.items.unshift(record);
    if (this.items.length > this.limit) this.items.length = this.limit;
  }

  pop(): ClosedTabRecord | null {
    return this.items.shift() ?? null;
  }

  peek(): ClosedTabRecord | null {
    return this.items[0] ?? null;
  }

  get size(): number {
    return this.items.length;
  }

  list(): readonly ClosedTabRecord[] {
    return this.items;
  }
}
