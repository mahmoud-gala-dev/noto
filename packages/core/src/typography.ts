import { z } from 'zod';
import { HEX_COLOR } from './contrast.js';

/** The families the app renders. The web app bundles the three named ones. */
export const FONT_FAMILIES = ['System', 'Cairo', 'Tajawal', 'Amiri', 'Serif', 'Monospace'] as const;
export type FontFamily = (typeof FONT_FAMILIES)[number];

const FONT_STACKS: Record<FontFamily, string> = {
  System: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
  Cairo: '"Cairo", ui-sans-serif, system-ui, sans-serif',
  Tajawal: '"Tajawal", ui-sans-serif, system-ui, sans-serif',
  Amiri: '"Amiri", "Times New Roman", serif',
  Serif: 'Georgia, "Times New Roman", serif',
  Monospace: 'ui-monospace, "Cascadia Mono", Consolas, "Courier New", monospace',
};

/** Anything outside the list resolves to the system stack, never to raw input. */
export function fontStack(family: string | null | undefined): string {
  if (family && (FONT_FAMILIES as readonly string[]).includes(family)) {
    return FONT_STACKS[family as FontFamily];
  }
  return FONT_STACKS.System;
}

/** A font family is a name, never a CSS value: it must resolve in the bundled
 *  or system allowlist before it reaches a style object. */
export const FontFamilySchema = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9 \-]{0,63}$/, 'expected a font family name');

const HexSchema = z.string().regex(HEX_COLOR, 'expected #RRGGBB');

export const TypographySchema = z.object({
  fontFamily: FontFamilySchema.nullable().default(null),
  fontSizePx: z.number().min(8).max(96).nullable().default(null),
  fontWeight: z
    .union([z.literal(300), z.literal(400), z.literal(500), z.literal(600), z.literal(700)])
    .nullable()
    .default(null),
  fontColor: HexSchema.nullable().default(null),
  headingColors: z.record(z.string(), HexSchema).default({}),
  lineHeight: z.number().min(1).max(2.5).nullable().default(null),
  letterSpacingPx: z.number().min(-2).max(10).nullable().default(null),
  paragraphSpacingPx: z.number().min(0).max(64).nullable().default(null),
  textAlign: z.enum(['left', 'center', 'right', 'justify']).nullable().default(null),
  textDecoration: z.enum(['none', 'underline', 'line-through']).nullable().default(null),
  fontStyle: z.enum(['normal', 'italic']).nullable().default(null),
});

export type Typography = z.infer<typeof TypographySchema>;
/** null means "inherit from the layer above". */
export type TypographyLayer = Partial<Typography>;

export function resolveTypography(layers: readonly TypographyLayer[]): Typography {
  const merged: Record<string, unknown> = {};
  for (let i = layers.length - 1; i >= 0; i -= 1) {
    const layer = layers[i] as TypographyLayer;
    for (const [key, value] of Object.entries(layer)) {
      if (value === undefined || value === null) continue;
      if (key === 'headingColors') {
        merged.headingColors = {
          ...(merged.headingColors as Record<string, string> | undefined),
          ...(value as Record<string, string>),
        };
        continue;
      }
      if (!(key in merged)) merged[key] = value;
    }
  }
  return TypographySchema.parse(merged);
}

/** A style object, not a CSS string: nothing a user types becomes a declaration. */
export function typographyToStyle(t: Typography): Record<string, string> {
  const style: Record<string, string> = {};
  if (t.fontFamily) style.fontFamily = fontStack(t.fontFamily);
  if (t.fontSizePx !== null) style.fontSize = `${t.fontSizePx}px`;
  if (t.fontWeight !== null) style.fontWeight = String(t.fontWeight);
  if (t.fontColor) style.color = t.fontColor;
  if (t.lineHeight !== null) style.lineHeight = String(t.lineHeight);
  if (t.letterSpacingPx !== null) style.letterSpacing = `${t.letterSpacingPx}px`;
  if (t.paragraphSpacingPx !== null) style.marginBlockEnd = `${t.paragraphSpacingPx}px`;
  if (t.textAlign) style.textAlign = t.textAlign;
  if (t.textDecoration) style.textDecoration = t.textDecoration;
  if (t.fontStyle) style.fontStyle = t.fontStyle;
  return style;
}
