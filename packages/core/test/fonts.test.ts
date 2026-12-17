import { describe, expect, it } from 'vitest';
import {
  FONT_FAMILIES,
  FONT_GROUPS,
  fontExtrasFromJson,
  fontExtrasToJson,
  fontStack,
  resolveTypography,
  typographyToStyle,
} from '../src/index.js';

describe('font library', () => {
  it('offers every bundled family in exactly one group', () => {
    const grouped = FONT_GROUPS.flatMap((group) => group.families);
    expect(new Set(grouped).size).toBe(grouped.length);
    expect([...grouped].sort()).toEqual([...FONT_FAMILIES].sort());
  });

  it('has more than one Arabic face and more than one Latin face', () => {
    const arabic = FONT_GROUPS.find((group) => group.id === 'arabic');
    const latin = FONT_GROUPS.find((group) => group.id === 'latin');
    expect(arabic?.families.length).toBeGreaterThanOrEqual(4);
    expect(latin?.families.length).toBeGreaterThanOrEqual(3);
  });

  it('offers handwriting faces for Arabic and for Latin, each drawn by its own font', () => {
    const arabic = FONT_GROUPS.find((group) => group.id === 'handwritingArabic');
    const latin = FONT_GROUPS.find((group) => group.id === 'handwritingLatin');
    expect(arabic?.families.length).toBeGreaterThanOrEqual(2);
    expect(latin?.families.length).toBeGreaterThanOrEqual(2);
    // An Arabic face is never asked to draw from a Latin-only stack: every
    // handwriting stack names its own family first.
    for (const family of [...(arabic?.families ?? []), ...(latin?.families ?? [])]) {
      expect(fontStack(family).startsWith(`"${family}"`)).toBe(true);
    }
    expect(fontStack('Aref Ruqaa')).toContain('Amiri');
    expect(fontStack('Lateef')).toContain('Amiri');
  });

  it('resolves a bundled face to a stack that names it first', () => {
    expect(fontStack('Noto Naskh Arabic').startsWith('"Noto Naskh Arabic"')).toBe(true);
    expect(fontStack('Reem Kufi').startsWith('"Reem Kufi"')).toBe(true);
    expect(fontStack('Inter').startsWith('"Inter"')).toBe(true);
    expect(fontStack('Lora').startsWith('"Lora"')).toBe(true);
    expect(fontStack('JetBrains Mono').startsWith('"JetBrains Mono"')).toBe(true);
  });

  it('falls back to the system stack for anything not bundled', () => {
    expect(fontStack('Comic Sans MS')).toBe(fontStack('System'));
    expect(fontStack(null)).toBe(fontStack('System'));
  });

  it('gives headings and code their own family without touching the body', () => {
    const style = typographyToStyle(
      resolveTypography([{ fontFamily: 'Cairo', headingFontFamily: 'Reem Kufi', codeFontFamily: 'JetBrains Mono' }]),
    );
    expect(style.fontFamily).toContain('Cairo');
    expect(style['--noto-heading-font']).toContain('Reem Kufi');
    expect(style['--noto-code-font']).toContain('JetBrains Mono');
  });

  it('writes no custom property when the extra families are unset', () => {
    const style = typographyToStyle(resolveTypography([{ fontFamily: 'Cairo' }]));
    expect(style['--noto-heading-font']).toBeUndefined();
    expect(style['--noto-code-font']).toBeUndefined();
  });

  it('round-trips the extra families through the preferences JSON', () => {
    const typography = resolveTypography([{ headingFontFamily: 'Amiri', codeFontFamily: 'JetBrains Mono' }]);
    const json = fontExtrasToJson(typography, '{"keep":true}');
    expect(JSON.parse(json)).toMatchObject({
      keep: true,
      headingFontFamily: 'Amiri',
      codeFontFamily: 'JetBrains Mono',
    });
    expect(fontExtrasFromJson(json)).toEqual({
      headingFontFamily: 'Amiri',
      codeFontFamily: 'JetBrains Mono',
    });
  });

  it('reads a name outside the allowlist or broken JSON as unset', () => {
    expect(fontExtrasFromJson('{"headingFontFamily":"Comic Sans MS"}')).toEqual({
      headingFontFamily: null,
      codeFontFamily: null,
    });
    expect(fontExtrasFromJson('not json')).toEqual({ headingFontFamily: null, codeFontFamily: null });
    expect(fontExtrasFromJson(null)).toEqual({ headingFontFamily: null, codeFontFamily: null });
  });
});
