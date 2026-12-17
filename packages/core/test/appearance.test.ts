import { describe, expect, it } from 'vitest';
import {
  appearanceToStored,
  appearanceToStyle,
  backgroundPaint,
  backgroundSurface,
  fontStack,
  mixHex,
  elementFontStyle,
  elementFontsFromJson,
  elementFontsToJson,
  emptyElementFonts,
  resolveDocumentAppearance,
  storedToAppearance,
} from '@noto/core';

describe('backgrounds', () => {
  it('paints over the theme surface by blending opacity into the colour', () => {
    const paint = backgroundPaint({ kind: 'solid', color: '#000000', opacity: 0.5 }, '#ffffff');
    expect(paint).toEqual({ backgroundColor: '#808080' });
    // Never `opacity`, which would fade the text as well as the paint.
    expect(paint.opacity).toBeUndefined();
  });

  it('leaves an inheriting document with no declarations at all', () => {
    expect(backgroundPaint({ kind: 'inherit' }, '#ffffff')).toEqual({});
    expect(backgroundSurface({ kind: 'inherit' })).toBeNull();
  });

  it('reads a gradient as its midpoint for contrast maths', () => {
    expect(backgroundSurface({ kind: 'gradient', from: '#000000', to: '#ffffff', angleDeg: 180, opacity: 1 })).toBe('#808080');
    expect(backgroundSurface({ kind: 'preset', presetId: 'dark-graphite', opacity: 1 })).toBe('#1b1d21');
  });

  it('mixes colours and clamps the ratio', () => {
    expect(mixHex('#000000', '#ffffff', 0)).toBe('#000000');
    expect(mixHex('#000000', '#ffffff', 1)).toBe('#ffffff');
    expect(mixHex('#000000', '#ffffff', 2)).toBe('#ffffff');
  });
});

describe('typography', () => {
  it('resolves a font from the allowlist and falls back for anything else', () => {
    expect(fontStack('Cairo')).toContain('Cairo');
    expect(fontStack('Comic Sans')).toBe(fontStack('System'));
    expect(fontStack(null)).toBe(fontStack('System'));
  });
});

describe('document appearance', () => {
  it('lets the document layer win over the defaults, and inherits what it omits', () => {
    const appearance = resolveDocumentAppearance(
      { typography: { fontSizePx: 22 } },
      { fontFamily: 'Cairo', fontSizePx: 15, lineHeight: 1.6 },
    );
    expect(appearance.typography.fontSizePx).toBe(22);
    expect(appearance.typography.fontFamily).toBe('Cairo');
    expect(appearance.typography.lineHeight).toBe(1.6);
    expect(appearance.background).toEqual({ kind: 'inherit' });
  });

  it('replaces a text colour that fails contrast, and says it did', () => {
    const style = appearanceToStyle({
      background: { kind: 'preset', presetId: 'dark-graphite', opacity: 1 },
      typography: resolveDocumentAppearance({ typography: { fontColor: '#202020' } }).typography,
    });
    expect(style.requestedColorRejected).toBe(true);
    expect(style.textColor).toBe('#ffffff');
    expect(style.ratio).toBeGreaterThan(4.5);
    expect(style.requestedRatio).toBeLessThan(4.5);
    expect(style.darkSurface).toBe(true);
  });

  it('keeps a text colour that passes', () => {
    const style = appearanceToStyle({
      background: { kind: 'preset', presetId: 'warm-cream', opacity: 1 },
      typography: resolveDocumentAppearance({ typography: { fontColor: '#3a2b12' } }).typography,
    });
    expect(style.requestedColorRejected).toBe(false);
    expect(style.textColor).toBe('#3a2b12');
    expect(style.darkSurface).toBe(false);
  });

  it('measures contrast against the theme surface when the document inherits', () => {
    const dark = appearanceToStyle(
      { background: { kind: 'inherit' }, typography: resolveDocumentAppearance({}).typography },
      '#1e1f22',
    );
    expect(dark.textColor).toBe('#ffffff');
  });

  it('round-trips through the stored columns', () => {
    const appearance = resolveDocumentAppearance({
      background: { kind: 'solid', color: '#123456', opacity: 0.8 },
      typography: { fontFamily: 'Amiri', fontSizePx: 20, fontWeight: 600, textAlign: 'center', lineHeight: 1.9 },
    });
    const stored = appearanceToStored(appearance);
    expect(stored.backgroundJson).toBe('{"kind":"solid","color":"#123456","opacity":0.8}');
    const back = storedToAppearance(stored);
    expect(back.background).toEqual({ kind: 'solid', color: '#123456', opacity: 0.8 });
    expect(back.typography).toEqual({
      fontFamily: 'Amiri',
      fontSizePx: 20,
      fontWeight: 600,
      textAlign: 'center',
      lineHeight: 1.9,
    });
  });

  it('treats a corrupt stored background as inherit instead of throwing', () => {
    expect(storedToAppearance({ backgroundJson: '{not json' }).background).toBeNull();
    expect(storedToAppearance({ backgroundJson: '{"kind":"nope"}' }).background).toBeNull();
    expect(storedToAppearance(null)).toEqual({ background: null, typography: {} });
  });

  it('stores nothing for a document that inherits everything', () => {
    const stored = appearanceToStored(resolveDocumentAppearance({}));
    expect(stored.backgroundJson).toBeNull();
    expect(stored.fontFamily).toBeNull();
  });
});

describe('the per-element faces', () => {
  it('reads nothing from an empty document', () => {
    const fonts = elementFontsFromJson(null);
    expect(fonts.paragraph).toBeNull();
    expect(fonts.headings.h1).toBeNull();
  });

  it('keeps a paragraph face and each heading level on its own', () => {
    const json = JSON.stringify({ paragraphFontFamily: 'Caveat', headingFonts: { h1: 'Aref Ruqaa', h3: 'Patrick Hand' } });
    const fonts = elementFontsFromJson(json);
    expect([fonts.paragraph, fonts.headings.h1, fonts.headings.h2, fonts.headings.h3]).toEqual([
      'Caveat',
      'Aref Ruqaa',
      null,
      'Patrick Hand',
    ]);
  });

  it('refuses a face that is not in the list', () => {
    const fonts = elementFontsFromJson(JSON.stringify({ paragraphFontFamily: 'Comic Sans', headingFonts: { h2: 'x; color: red' } }));
    expect([fonts.paragraph, fonts.headings.h2]).toEqual([null, null]);
  });

  it('writes the faces back without losing what the JSON already held', () => {
    const fonts = emptyElementFonts();
    fonts.paragraph = 'Lateef';
    fonts.headings.h2 = 'Amiri';
    const json = elementFontsToJson(fonts, JSON.stringify({ headingFontFamily: 'Caveat' }));
    const parsed = JSON.parse(json);
    expect(parsed.headingFontFamily).toBe('Caveat');
    expect(parsed.paragraphFontFamily).toBe('Lateef');
    expect(parsed.headingFonts.h2).toBe('Amiri');
  });

  it('turns only the chosen faces into variables', () => {
    const fonts = emptyElementFonts();
    fonts.headings.h1 = 'Caveat';
    const style = elementFontStyle(fonts);
    expect(Object.keys(style)).toEqual(['--noto-font-h1']);
  });
});
