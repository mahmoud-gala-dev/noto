/**
 * Per-document appearance: the background a document is painted on and the
 * typography it is written in.
 *
 * Two rules hold everywhere in this file. A font is chosen from a list, never
 * typed as CSS, so a document setting cannot inject a declaration. And a
 * background is painted over the theme surface with its opacity blended into the
 * colour, never by setting `opacity` on the element, which would fade the text
 * along with the paint.
 */

import { BACKGROUND_PRESETS, backgroundToStyle, type Background } from './background.js';
import { BackgroundSchema } from './background.js';
import { HEX_COLOR, contrastRatio, readableTextColor, relativeLuminance, type HexColor } from './contrast.js';
import { FONT_FAMILIES, fontStack, resolveTypography, typographyToStyle, type Typography, type TypographyLayer } from './typography.js';
export { FONT_FAMILIES, FONT_GROUPS, fontStack, type FontFamily } from './typography.js';

/** Heading and code faces have no column of their own; they travel in the
 *  document preferences JSON, and a name outside the allowlist reads as unset. */
export interface FontExtras {
  headingFontFamily: string | null;
  codeFontFamily: string | null;
}

const isFamily = (value: unknown): value is string =>
  typeof value === 'string' && (FONT_FAMILIES as readonly string[]).includes(value);

/** The faces that belong to one element rather than to the whole document:
 *  the paragraph, and each heading level on its own. */
export type HeadingLevel = 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
export const HEADING_LEVELS: readonly HeadingLevel[] = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'];

export interface ElementFonts {
  paragraph: string | null;
  headings: Record<HeadingLevel, string | null>;
}

export function emptyElementFonts(): ElementFonts {
  return {
    paragraph: null,
    headings: { h1: null, h2: null, h3: null, h4: null, h5: null, h6: null },
  };
}

/** The per-element faces travel in the document preferences JSON, like the
 *  heading and code faces, and a name outside the allowlist reads as unset. */
export function elementFontsFromJson(customJson: string | null | undefined): ElementFonts {
  const fonts = emptyElementFonts();
  if (!customJson) return fonts;
  try {
    const parsed = JSON.parse(customJson) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return fonts;
    if (isFamily(parsed.paragraphFontFamily)) fonts.paragraph = parsed.paragraphFontFamily;
    const headings = parsed.headingFonts;
    if (headings && typeof headings === 'object') {
      for (const level of HEADING_LEVELS) {
        const value = (headings as Record<string, unknown>)[level];
        if (isFamily(value)) fonts.headings[level] = value;
      }
    }
    return fonts;
  } catch {
    return fonts;
  }
}

/** Writes the per-element faces back into the JSON, keeping everything else. */
export function elementFontsToJson(fonts: ElementFonts, existing: string | null | undefined): string {
  let base: Record<string, unknown> = {};
  if (existing) {
    try {
      const parsed: unknown = JSON.parse(existing);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        base = parsed as Record<string, unknown>;
      }
    } catch {
      base = {};
    }
  }
  base.paragraphFontFamily = fonts.paragraph;
  const headings: Record<string, string | null> = {};
  for (const level of HEADING_LEVELS) headings[level] = fonts.headings[level];
  base.headingFonts = headings;
  return JSON.stringify(base);
}

/** The CSS variables one element's face becomes, ready for the editor surface. */
export function elementFontStyle(fonts: ElementFonts): Record<string, string> {
  const style: Record<string, string> = {};
  if (fonts.paragraph) style['--noto-font-p'] = fontStack(fonts.paragraph);
  for (const level of HEADING_LEVELS) {
    const family = fonts.headings[level];
    if (family) style[`--noto-font-${level}`] = fontStack(family);
  }
  return style;
}

export function fontExtrasFromJson(customJson: string | null | undefined): FontExtras {
  const empty: FontExtras = { headingFontFamily: null, codeFontFamily: null };
  if (!customJson) return empty;
  try {
    const parsed = JSON.parse(customJson) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return empty;
    return {
      headingFontFamily: isFamily(parsed.headingFontFamily) ? parsed.headingFontFamily : null,
      codeFontFamily: isFamily(parsed.codeFontFamily) ? parsed.codeFontFamily : null,
    };
  } catch {
    return empty;
  }
}

export function fontExtrasToJson(
  typography: Typography,
  existing: string | null | undefined,
): string {
  let base: Record<string, unknown> = {};
  if (existing) {
    try {
      const parsed: unknown = JSON.parse(existing);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        base = parsed as Record<string, unknown>;
      }
    } catch {
      base = {};
    }
  }
  base.headingFontFamily = typography.headingFontFamily;
  base.codeFontFamily = typography.codeFontFamily;
  return JSON.stringify(base);
}

export const DEFAULT_BACKGROUND: Background = { kind: 'inherit' };

export const THEME_SURFACES = { light: '#ffffff', dark: '#1e1f22' } as const;

export function mixHex(a: HexColor, b: HexColor, t: number): HexColor {
  if (!HEX_COLOR.test(a) || !HEX_COLOR.test(b)) return a;
  const weight = Math.min(1, Math.max(0, t));
  const channel = (offset: number) => {
    const from = parseInt(a.slice(1 + offset * 2, 3 + offset * 2), 16);
    const to = parseInt(b.slice(1 + offset * 2, 3 + offset * 2), 16);
    return Math.round(from + (to - from) * weight)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${channel(0)}${channel(1)}${channel(2)}`;
}

/** The colour a background reads as. Null means "whatever the theme is". */
export function backgroundSurface(background: Background): HexColor | null {
  switch (background.kind) {
    case 'inherit':
      return null;
    case 'preset': {
      const preset = BACKGROUND_PRESETS[background.presetId];
      return preset.kind === 'gradient' ? mixHex(preset.from ?? '#ffffff', preset.to ?? '#ffffff', 0.5) : (preset.color ?? '#ffffff');
    }
    case 'solid':
      return background.color;
    case 'gradient':
      return mixHex(background.from, background.to, 0.5);
  }
}

/** Style for the pane behind the text. Opacity is blended, not applied. */
export function backgroundPaint(background: Background, base: HexColor): Record<string, string> {
  switch (background.kind) {
    case 'inherit':
      return {};
    case 'preset': {
      const preset = BACKGROUND_PRESETS[background.presetId];
      if (preset.kind === 'gradient') {
        return {
          backgroundImage: `linear-gradient(${preset.angleDeg ?? 180}deg, ${mixHex(base, preset.from ?? '#ffffff', background.opacity)}, ${mixHex(base, preset.to ?? '#ffffff', background.opacity)})`,
        };
      }
      return { backgroundColor: mixHex(base, preset.color ?? '#ffffff', background.opacity) };
    }
    case 'solid':
      return { backgroundColor: mixHex(base, background.color, background.opacity) };
    case 'gradient':
      return {
        backgroundImage: `linear-gradient(${background.angleDeg}deg, ${mixHex(base, background.from, background.opacity)}, ${mixHex(base, background.to, background.opacity)})`,
      };
  }
}

export interface DocumentAppearance {
  background: Background;
  typography: Typography;
}

export interface AppearanceStyle {
  /** Background declarations for the editor pane. */
  surface: Record<string, string>;
  /** Typography declarations, including the colour actually used. */
  text: Record<string, string>;
  textColor: HexColor;
  ratio: number;
  /** The ratio the colour the user picked would have had, when it was replaced. */
  requestedRatio: number;
  meetsMinimum: boolean;
  /** True when the colour the user picked failed contrast and was replaced. */
  requestedColorRejected: boolean;
  darkSurface: boolean;
}

export function resolveDocumentAppearance(
  layer: { background?: Background | null; typography?: TypographyLayer | null },
  defaults: TypographyLayer = {},
): DocumentAppearance {
  return {
    background: layer.background ?? DEFAULT_BACKGROUND,
    // resolveTypography gives the last layer priority, so the document goes last.
    typography: resolveTypography([defaults, layer.typography ?? {}]),
  };
}

export function appearanceToStyle(
  appearance: DocumentAppearance,
  themeSurface: HexColor = THEME_SURFACES.light,
  minimum = 4.5,
): AppearanceStyle {
  const surface = backgroundSurface(appearance.background) ?? themeSurface;
  const read = readableTextColor(surface, appearance.typography.fontColor ?? undefined, minimum);
  return {
    surface: backgroundPaint(appearance.background, themeSurface),
    text: typographyToStyle({ ...appearance.typography, fontColor: read.color }),
    textColor: read.color,
    ratio: Math.round(read.ratio * 100) / 100,
    requestedRatio: appearance.typography.fontColor
      ? Math.round(contrastRatio(surface, appearance.typography.fontColor) * 100) / 100
      : Math.round(read.ratio * 100) / 100,
    meetsMinimum: read.meetsMinimum,
    requestedColorRejected: Boolean(appearance.typography.fontColor) && read.color !== appearance.typography.fontColor,
    darkSurface: relativeLuminance(surface) < 0.4,
  };
}

/** The columns a document's preferences are stored in. */
export interface StoredAppearance {
  backgroundJson: string | null;
  fontFamily: string | null;
  fontSizePx: number | null;
  fontWeight: number | null;
  fontColor: string | null;
  lineHeight: number | null;
  letterSpacingPx: number | null;
  paragraphSpacingPx: number | null;
  textAlign: string | null;
}

/** Stored rows in, layers out. A corrupt or unknown background reads as inherit. */
export function storedToAppearance(stored: Partial<StoredAppearance> | null): {
  background: Background | null;
  typography: TypographyLayer;
} {
  if (!stored) return { background: null, typography: {} };
  let background: Background | null = null;
  if (stored.backgroundJson) {
    try {
      const parsed = BackgroundSchema.safeParse(JSON.parse(stored.backgroundJson));
      background = parsed.success ? parsed.data : null;
    } catch {
      background = null;
    }
  }
  const typography: TypographyLayer = {};
  if (stored.fontFamily) typography.fontFamily = stored.fontFamily;
  if (stored.fontSizePx !== null && stored.fontSizePx !== undefined) typography.fontSizePx = stored.fontSizePx;
  if (stored.fontWeight !== null && stored.fontWeight !== undefined) {
    typography.fontWeight = stored.fontWeight as Typography['fontWeight'];
  }
  if (stored.fontColor) typography.fontColor = stored.fontColor;
  if (stored.lineHeight !== null && stored.lineHeight !== undefined) typography.lineHeight = stored.lineHeight;
  if (stored.letterSpacingPx !== null && stored.letterSpacingPx !== undefined) {
    typography.letterSpacingPx = stored.letterSpacingPx;
  }
  if (stored.paragraphSpacingPx !== null && stored.paragraphSpacingPx !== undefined) {
    typography.paragraphSpacingPx = stored.paragraphSpacingPx;
  }
  if (stored.textAlign) typography.textAlign = stored.textAlign as Typography['textAlign'];
  return { background, typography };
}

/** Layers in, columns out, so a save never drops a field the panel can set. */
export function appearanceToStored(appearance: DocumentAppearance): StoredAppearance {
  const t = appearance.typography;
  return {
    backgroundJson: appearance.background.kind === 'inherit' ? null : JSON.stringify(appearance.background),
    fontFamily: t.fontFamily,
    fontSizePx: t.fontSizePx,
    fontWeight: t.fontWeight,
    fontColor: t.fontColor,
    lineHeight: t.lineHeight,
    letterSpacingPx: t.letterSpacingPx,
    paragraphSpacingPx: t.paragraphSpacingPx,
    textAlign: t.textAlign,
  };
}
