import { describe, expect, it } from 'vitest';
import { contrastRatio, ensureContrast } from '../src/contrast';

describe('ensureContrast', () => {
  it('leaves a colour that already passes alone', () => {
    expect(ensureContrast('#111111', '#ececec')).toBe('#111111');
  });

  it('darkens an accent until it clears 4.5:1 on a light strip', () => {
    const fixed = ensureContrast('#2563eb', '#ececec');
    expect(contrastRatio(fixed as `#${string}`, '#ececec')).toBeGreaterThanOrEqual(4.5);
    expect(fixed).not.toBe('#2563eb');
  });

  it('lightens on a dark strip instead of darkening', () => {
    const fixed = ensureContrast('#1d4ed8', '#262626');
    expect(contrastRatio(fixed as `#${string}`, '#262626')).toBeGreaterThanOrEqual(4.5);
  });

  it('returns the input untouched when it is not a hex colour', () => {
    expect(ensureContrast('rebeccapurple', '#ececec')).toBe('rebeccapurple');
  });
});
