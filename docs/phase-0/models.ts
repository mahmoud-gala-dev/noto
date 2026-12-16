/**
 * NOTO Phase 0 - core data models (architecture artefact, not wired to an app).
 *
 * These schemas are the contract between every package: the store adapters
 * validate what they read, the IPC boundary validates what it receives, and
 * the import path validates what a file claims to be. One definition, three
 * consumers, no duplicated validation.
 */
import { z } from 'zod';

/* ------------------------------------------------------------------ ids --- */

export const IdSchema = z
  .string()
  .regex(/^[0-9A-HJKMNP-TV-Z]{26}$/, 'expected a 26-character ULID');
export type Id = z.infer<typeof IdSchema>;

export const HexColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'expected #RRGGBB');
export type HexColor = z.infer<typeof HexColorSchema>;

/** Stored icon identifier. Membership in the icon set is checked at runtime
 *  against the icon map; SVG markup is never stored or rendered. */
export const IconNameSchema = z
  .string()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'expected a kebab-case icon name')
  .max(64);
export type IconName = z.infer<typeof IconNameSchema>;

/* ------------------------------------------------------- fractional order --- */

const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz';
export const PositionSchema = z
  .string()
  .regex(/^[0-9a-z]{1,32}$/, 'expected a fractional index string');
export type Position = z.infer<typeof PositionSchema>;

/**
 * Ordering key between two siblings. Reordering one item writes one row;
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
    const dLo = i < lo.length ? DIGITS.indexOf(lo[i]) : -1;
    const dHi = i < hi.length ? DIGITS.indexOf(hi[i]) : DIGITS.length;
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

/* ------------------------------------------------------------- tab groups --- */

export const EditorTypeSchema = z.enum(['rich', 'code', 'plain']);
export type EditorType = z.infer<typeof EditorTypeSchema>;

/** The nine palette colours from spec section 4, plus 'custom' for a picked hex. */
export const PaletteTokenSchema = z.enum([
  'blue', 'purple', 'green', 'red', 'orange',
  'pink', 'teal', 'yellow', 'gray', 'custom',
]);
export type PaletteToken = z.infer<typeof PaletteTokenSchema>;

/** Palette values are tuned for a light and a dark surface; the group keeps the
 *  token so it can follow the app theme, and the resolved hex for custom picks. */
export const GROUP_PALETTE: Record<Exclude<PaletteToken, 'custom'>, { light: HexColor; dark: HexColor }> = {
  blue:   { light: '#2563eb', dark: '#60a5fa' },
  purple: { light: '#7c3aed', dark: '#a78bfa' },
  green:  { light: '#15803d', dark: '#4ade80' },
  red:    { light: '#b91c1c', dark: '#f87171' },
  orange: { light: '#c2410c', dark: '#fb923c' },
  pink:   { light: '#be185d', dark: '#f472b6' },
  teal:   { light: '#0f766e', dark: '#2dd4bf' },
  yellow: { light: '#a16207', dark: '#facc15' },
  gray:   { light: '#4b5563', dark: '#9ca3af' },
};

export const TabGroupSchema = z
  .object({
    id: IdSchema,
    workspaceId: IdSchema.nullable(), // null = a group that spans workspaces
    name: z.string().trim().min(1, 'a group needs a name').max(60),
    colorToken: PaletteTokenSchema.default('custom'),
    colorHex: HexColorSchema,
    icon: IconNameSchema.nullable().default(null),
    position: PositionSchema,
    collapsed: z.boolean().default(false),
    pinned: z.boolean().default(false),
    isDefault: z.boolean().default(false),
    createdAt: z.number().int().nonnegative(),
    updatedAt: z.number().int().nonnegative(),
    deletedAt: z.number().int().nonnegative().nullable().default(null),
  })
  .refine((g) => g.updatedAt >= g.createdAt, {
    message: 'updatedAt precedes createdAt',
    path: ['updatedAt'],
  })
  .refine((g) => !(g.isDefault && g.deletedAt !== null), {
    message: 'a deleted group cannot be the default group',
    path: ['isDefault'],
  });
export type TabGroup = z.infer<typeof TabGroupSchema>;

/* ---------------------------------------------------------- typography --- */

/** A font family is a name, never a CSS value: it must resolve in the bundled /
 *  system allowlist before it reaches a style object. */
export const FontFamilySchema = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9 \-]{0,63}$/, 'expected a font family name');

export const TypographySchema = z.object({
  fontFamily: FontFamilySchema.nullable().default(null),
  fontSizePx: z.number().min(8).max(96).nullable().default(null),
  fontWeight: z.union([z.literal(300), z.literal(400), z.literal(500), z.literal(600), z.literal(700)]).nullable().default(null),
  fontColor: HexColorSchema.nullable().default(null),
  headingColors: z.record(z.string(), HexColorSchema).default({}),
  lineHeight: z.number().min(1).max(2.5).nullable().default(null),
  letterSpacingPx: z.number().min(-2).max(10).nullable().default(null),
  paragraphSpacingPx: z.number().min(0).max(64).nullable().default(null),
  textAlign: z.enum(['left', 'center', 'right', 'justify']).nullable().default(null),
  textDecoration: z.enum(['none', 'underline', 'line-through']).nullable().default(null),
  fontStyle: z.enum(['normal', 'italic']).nullable().default(null),
});
export type Typography = z.infer<typeof TypographySchema>;

/** null means "inherit from the layer above", which is what makes app defaults,
 *  workspace defaults and document overrides composable without copying values
 *  down the tree on every write. */
export type TypographyLayer = Partial<Typography>;

export function resolveTypography(layers: TypographyLayer[]): Typography {
  const merged: Record<string, unknown> = {};
  for (let i = layers.length - 1; i >= 0; i -= 1) {
    const layer = layers[i];
    for (const [key, value] of Object.entries(layer)) {
      if (value === undefined || value === null) continue;
      if (key === 'headingColors') {
        merged.headingColors = { ...(merged.headingColors as object | undefined), ...(value as object) };
        continue;
      }
      if (!(key in merged)) merged[key] = value;
    }
  }
  return TypographySchema.parse(merged);
}

/** Style object, not a CSS string: nothing a user types can become a declaration. */
export function typographyToStyle(t: Typography): Record<string, string> {
  const style: Record<string, string> = {};
  if (t.fontFamily) style.fontFamily = `"${t.fontFamily}", ui-sans-serif, system-ui, sans-serif`;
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

/* ---------------------------------------------------------- backgrounds --- */

export const BackgroundPresetSchema = z.enum([
  'dark-graphite', 'midnight-blue', 'deep-purple', 'forest-green', 'warm-cream',
  'soft-white', 'light-gray', 'ocean-blue', 'lavender', 'sand',
]);
export type BackgroundPreset = z.infer<typeof BackgroundPresetSchema>;

export const BACKGROUND_PRESETS: Record<BackgroundPreset, { label: string; kind: 'solid' | 'gradient'; color?: HexColor; from?: HexColor; to?: HexColor; angleDeg?: number; surface: 'light' | 'dark' }> = {
  'dark-graphite': { label: 'Dark Graphite', kind: 'solid', color: '#1b1d21', surface: 'dark' },
  'midnight-blue': { label: 'Midnight Blue', kind: 'gradient', from: '#0b1b33', to: '#132a4a', angleDeg: 160, surface: 'dark' },
  'deep-purple':   { label: 'Deep Purple',   kind: 'gradient', from: '#1d1230', to: '#2f1b4d', angleDeg: 160, surface: 'dark' },
  'forest-green':  { label: 'Forest Green',  kind: 'solid', color: '#13251b', surface: 'dark' },
  'warm-cream':    { label: 'Warm Cream',    kind: 'solid', color: '#f6efe1', surface: 'light' },
  'soft-white':    { label: 'Soft White',    kind: 'solid', color: '#fbfbfa', surface: 'light' },
  'light-gray':    { label: 'Light Gray',    kind: 'solid', color: '#eceef1', surface: 'light' },
  'ocean-blue':    { label: 'Ocean Blue',    kind: 'gradient', from: '#e6f1fb', to: '#cfe4f7', angleDeg: 160, surface: 'light' },
  'lavender':      { label: 'Lavender',      kind: 'solid', color: '#efe9fb', surface: 'light' },
  'sand':          { label: 'Sand',          kind: 'solid', color: '#eee4d3', surface: 'light' },
};

const OpacitySchema = z.number().min(0).max(1).default(1);

export const BackgroundSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('inherit') }),
  z.object({ kind: z.literal('preset'), presetId: BackgroundPresetSchema, opacity: OpacitySchema }),
  z.object({ kind: z.literal('solid'), color: HexColorSchema, opacity: OpacitySchema }),
  z.object({
    kind: z.literal('gradient'),
    from: HexColorSchema,
    to: HexColorSchema,
    angleDeg: z.number().min(0).max(360).default(180),
    opacity: OpacitySchema,
  }),
]);
export type Background = z.infer<typeof BackgroundSchema>;

/** Resolves inheritance and returns a React style object. The document layer
 *  never touches the app theme; it only supplies its own surface. */
export function backgroundToStyle(bg: Background): Record<string, string> {
  switch (bg.kind) {
    case 'inherit':
      return {};
    case 'preset': {
      const preset = BACKGROUND_PRESETS[bg.presetId];
      if (preset.kind === 'gradient') {
        return {
          backgroundImage: `linear-gradient(${preset.angleDeg ?? 180}deg, ${preset.from}, ${preset.to})`,
          opacity: String(bg.opacity),
        };
      }
      return { backgroundColor: preset.color ?? '#ffffff', opacity: String(bg.opacity) };
    }
    case 'solid':
      return { backgroundColor: bg.color, opacity: String(bg.opacity) };
    case 'gradient':
      return {
        backgroundImage: `linear-gradient(${bg.angleDeg}deg, ${bg.from}, ${bg.to})`,
        opacity: String(bg.opacity),
      };
  }
}

/* ------------------------------------------------------------ contrast --- */

function channel(hex: HexColor, index: number): number {
  return parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16) / 255;
}

export function relativeLuminance(hex: HexColor): number {
  const [r, g, b] = [channel(hex, 0), channel(hex, 1), channel(hex, 2)].map((c) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: HexColor, b: HexColor): number {
  const [la, lb] = [relativeLuminance(a), relativeLuminance(b)];
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Spec 7 asks backgrounds to keep text readable. A chosen text colour wins when
 * it passes; otherwise the editor uses the readable default and the settings UI
 * shows the ratio instead of silently shipping unreadable text.
 */
export function readableTextColor(
  background: HexColor,
  preferred?: HexColor,
  minimum = 4.5,
): { color: HexColor; ratio: number; meetsMinimum: boolean } {
  if (preferred) {
    const ratio = contrastRatio(background, preferred);
    if (ratio >= minimum) return { color: preferred, ratio, meetsMinimum: true };
  }
  const onLight = contrastRatio(background, '#111111');
  const onDark = contrastRatio(background, '#ffffff');
  const color: HexColor = onLight >= onDark ? '#111111' : '#ffffff';
  const ratio = Math.max(onLight, onDark);
  return { color, ratio, meetsMinimum: ratio >= minimum };
}

/* --------------------------------------------------- document preferences --- */

export const DocumentPreferencesSchema = z.object({
  documentId: IdSchema,
  background: BackgroundSchema.default({ kind: 'inherit' }),
  typography: TypographySchema.prefault({}),
  editorTheme: z.string().max(64).nullable().default(null),
  wordWrap: z.boolean().nullable().default(null),
  custom: z.record(z.string(), z.unknown()).default({}),
  updatedAt: z.number().int().nonnegative(),
});
export type DocumentPreferences = z.infer<typeof DocumentPreferencesSchema>;

/* ------------------------------------------------------- command registry --- */

export type CommandScope =
  | 'tab'
  | 'tabGroup'
  | 'editor'
  | 'selection'
  | 'media'
  | 'workspaceNode';

export interface TabCommandContext { tabId: Id; documentId: Id; groupId: Id | null; pinned: boolean; dirty: boolean; }
export interface TabGroupCommandContext { groupId: Id; workspaceId: Id | null; isDefault: boolean; tabCount: number; }
export interface EditorCommandContext { documentId: Id; editorType: EditorType; canUndo: boolean; canRedo: boolean; hasSelection: boolean; }
export interface SelectionCommandContext extends EditorCommandContext { selectedText: string; }
export interface MediaCommandContext { documentId: Id; attachmentId: Id; mimeType: string; }
export interface WorkspaceNodeCommandContext { nodeId: Id; nodeKind: 'workspace' | 'folder' | 'document'; parentId: Id | null; }

export interface CommandContextMap {
  tab: TabCommandContext;
  tabGroup: TabGroupCommandContext;
  editor: EditorCommandContext;
  selection: SelectionCommandContext;
  media: MediaCommandContext;
  workspaceNode: WorkspaceNodeCommandContext;
}

/**
 * One definition per action, referenced by the menu, the keyboard map and the
 * toolbar. The menu never owns behaviour: it renders ids and calls run().
 */
export interface CommandDefinition<S extends CommandScope = CommandScope> {
  readonly id: string;
  readonly scope: S;
  readonly titleKey: string;
  readonly icon?: IconName;
  readonly shortcut?: string;
  readonly danger?: boolean;
  enabled(ctx: CommandContextMap[S]): boolean;
  /** Shown as a tooltip and announced by the screen reader when disabled. */
  disabledReason?(ctx: CommandContextMap[S]): string;
  run(ctx: CommandContextMap[S]): void | Promise<void>;
  /** Submenu contents, resolved against the same context. */
  children?(ctx: CommandContextMap[S]): readonly string[];
}

export type AnyCommandDefinition = CommandDefinition<CommandScope>;
