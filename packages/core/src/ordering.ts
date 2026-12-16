const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz';

export type Position = string;

/**
 * Ordering key between two siblings. Reordering one item writes one row:
 * the neighbours are untouched, so a drag never rewrites the whole list and
 * two devices inserting at the same spot do not collide on integer ranks.
 */
export function positionBetween(a: Position | null, b: Position | null): Position {
  const lo = a ?? '';
  const hi = b ?? '';
  if (a !== null && b !== null && a >= b) {
    throw new Error(`positionBetween: ${a} >= ${b}`);
  }
  for (let i = 0; i < 64; i += 1) {
    const dLo = i < lo.length ? DIGITS.indexOf(lo[i] as string) : -1;
    const dHi = i < hi.length ? DIGITS.indexOf(hi[i] as string) : DIGITS.length;
    if (dHi - dLo > 1) {
      const mid = Math.floor((dLo + dHi) / 2);
      return lo.slice(0, i) + DIGITS[mid];
    }
  }
  throw new Error('positionBetween: position space exhausted');
}

export const positionFirst = (): Position => positionBetween(null, null);
export const positionAfter = (last: Position | null): Position => positionBetween(last, null);
export const positionBefore = (first: Position | null): Position => positionBetween(null, first);

export const isOrdered = (positions: readonly Position[]): boolean =>
  positions.every((p, i) => i === 0 || (positions[i - 1] as string) < p);
