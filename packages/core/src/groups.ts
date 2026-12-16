import type { TabLike } from './tabs.js';
import { sortTabs } from './tabs.js';

export type PaletteToken =
  | 'blue'
  | 'purple'
  | 'green'
  | 'red'
  | 'orange'
  | 'pink'
  | 'teal'
  | 'yellow'
  | 'gray'
  | 'custom';

/**
 * The nine palette colours from the spec, tuned for a light and a dark surface.
 * A group stores the token so it can follow the app theme, and the resolved hex
 * for a custom pick.
 */
export const GROUP_PALETTE: Record<Exclude<PaletteToken, 'custom'>, { light: string; dark: string }> = {
  blue: { light: '#2563eb', dark: '#60a5fa' },
  purple: { light: '#7c3aed', dark: '#a78bfa' },
  green: { light: '#15803d', dark: '#4ade80' },
  red: { light: '#b91c1c', dark: '#f87171' },
  orange: { light: '#c2410c', dark: '#fb923c' },
  pink: { light: '#be185d', dark: '#f472b6' },
  teal: { light: '#0f766e', dark: '#2dd4bf' },
  yellow: { light: '#a16207', dark: '#facc15' },
  gray: { light: '#4b5563', dark: '#9ca3af' },
};

export const PALETTE_TOKENS = Object.keys(GROUP_PALETTE) as Array<Exclude<PaletteToken, 'custom'>>;

export function groupColor(token: string, theme: 'light' | 'dark', fallback = '#4b5563'): string {
  const entry = GROUP_PALETTE[token as Exclude<PaletteToken, 'custom'>];
  return entry ? entry[theme] : fallback;
}

export interface GroupLike {
  id: string;
  name: string;
  position: string;
  pinned: boolean;
  collapsed: boolean;
  colorHex: string;
  colorToken: string;
  icon: string | null;
}

export interface GroupedTab<T extends TabLike> {
  group: GroupLike | null;
  tabs: T[];
}

/**
 * Tabs as the strip renders them: pinned groups first, then by position, with
 * the ungrouped tabs in one trailing pseudo-group. A tab whose group is gone
 * falls into the ungrouped bucket instead of disappearing.
 */
export function groupTabs<T extends TabLike & { groupId: string | null }>(
  tabs: readonly T[],
  groups: readonly GroupLike[],
): GroupedTab<T>[] {
  const orderedGroups = [...groups].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return a.position < b.position ? -1 : a.position > b.position ? 1 : 0;
  });
  const buckets: GroupedTab<T>[] = orderedGroups.map((group) => ({
    group,
    tabs: sortTabs(tabs.filter((tab) => tab.groupId === group.id)),
  }));
  const known = new Set(orderedGroups.map((group) => group.id));
  const loose = sortTabs(tabs.filter((tab) => !tab.groupId || !known.has(tab.groupId)));
  if (loose.length > 0 || buckets.length === 0) buckets.push({ group: null, tabs: loose });
  return buckets;
}

/** The tab that should become active when the active one leaves the strip. */
export function nextTabAfterClose<T extends TabLike>(
  tabs: readonly T[],
  closingId: string,
): string | null {
  const ordered = sortTabs(tabs);
  const index = ordered.findIndex((tab) => tab.id === closingId);
  if (index === -1) return null;
  const remaining = ordered.filter((tab) => tab.id !== closingId);
  if (remaining.length === 0) return null;
  const neighbour = remaining[Math.min(index, remaining.length - 1)];
  return neighbour?.id ?? null;
}
