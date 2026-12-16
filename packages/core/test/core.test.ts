import { describe, expect, it } from 'vitest';
import {
  BACKGROUND_PRESETS,
  backgroundToStyle,
  contrastRatio,
  isId,
  newId,
  positionAfter,
  positionBetween,
  positionFirst,
  readableTextColor,
  resolveTypography,
  typographyToStyle,
} from '@noto/core';

describe('ids', () => {
  it('generates sortable ULIDs', () => {
    const a = newId();
    const b = newId();
    expect(isId(a)).toBe(true);
    expect(isId(b)).toBe(true);
    expect(a < b).toBe(true);
  });

  it('rejects a non-id', () => {
    expect(isId('noto')).toBe(false);
  });
});

describe('ordering', () => {
  it('produces keys strictly between neighbours', () => {
    const first = positionFirst();
    const last = positionAfter(first);
    const middle = positionBetween(first, last);
    expect(first < middle).toBe(true);
    expect(middle < last).toBe(true);
  });

  it('appends without touching existing keys', () => {
    let last: string | null = null;
    const keys: string[] = [];
    for (let i = 0; i < 200; i += 1) {
      last = positionAfter(last);
      keys.push(last);
    }
    const sorted = [...keys].sort();
    expect(sorted).toEqual(keys);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('refuses an inverted range', () => {
    expect(() => positionBetween('q', 'h')).toThrow();
  });
});

describe('typography', () => {
  it('resolves document over workspace over app, and merges heading colours', () => {
    const resolved = resolveTypography([
      { fontSizePx: 15, fontColor: '#222222', headingColors: { h1: '#111111' } },
      { fontSizePx: 18 },
      { headingColors: { h2: '#333333' }, lineHeight: 1.7 },
    ]);
    expect(resolved.fontSizePx).toBe(18);
    expect(resolved.fontColor).toBe('#222222');
    expect(resolved.lineHeight).toBe(1.7);
    expect(resolved.headingColors).toEqual({ h1: '#111111', h2: '#333333' });
  });

  it('turns settings into a style object, never a CSS string', () => {
    const style = typographyToStyle(resolveTypography([{ fontFamily: 'Cairo', fontSizePx: 17 }]));
    expect(style.fontFamily).toContain('Cairo');
    expect(style.fontSize).toBe('17px');
  });

  it('rejects out-of-range sizes and unknown font shapes', () => {
    expect(() => resolveTypography([{ fontSizePx: 400 }])).toThrow();
    expect(() => resolveTypography([{ fontFamily: 'Cairo; background: url(evil)' }])).toThrow();
  });
});

describe('contrast', () => {
  it('measures the known extremes', () => {
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 2);
    expect(contrastRatio('#fbfbfa', '#ffffff')).toBeCloseTo(1.04, 2);
  });

  it('picks readable text and reports the ratio', () => {
    const onLight = readableTextColor('#fbfbfa', '#eeeeee');
    expect(onLight.color).toBe('#111111');
    expect(onLight.meetsMinimum).toBe(true);
    expect(onLight.ratio).toBeGreaterThan(18);

    const onDark = readableTextColor('#1b1d21');
    expect(onDark.color).toBe('#ffffff');
    expect(onDark.ratio).toBeGreaterThan(16);
  });

  it('keeps a preferred colour that already passes', () => {
    const result = readableTextColor('#ffffff', '#333333');
    expect(result.color).toBe('#333333');
    expect(result.meetsMinimum).toBe(true);
  });
});

describe('backgrounds', () => {
  it('offers the ten presets from the spec', () => {
    expect(Object.keys(BACKGROUND_PRESETS)).toHaveLength(10);
  });

  it('renders a preset gradient as a style object', () => {
    const style = backgroundToStyle({ kind: 'preset', presetId: 'midnight-blue', opacity: 1 });
    expect(style.backgroundImage).toBe('linear-gradient(160deg, #0b1b33, #132a4a)');
  });

  it('inherits as an empty style, so the app theme shows through', () => {
    expect(backgroundToStyle({ kind: 'inherit' })).toEqual({});
  });

  it('renders a custom solid colour', () => {
    const style = backgroundToStyle({ kind: 'solid', color: '#123456', opacity: 0.9 });
    expect(style).toEqual({ backgroundColor: '#123456', opacity: '0.9' });
  });
});
