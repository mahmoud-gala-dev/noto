import { z } from 'zod';
import { HEX_COLOR } from './contrast.js';

const HexSchema = z.string().regex(HEX_COLOR, 'expected #RRGGBB');
const OpacitySchema = z.number().min(0).max(1).default(1);

export const BackgroundPresetSchema = z.enum([
  'dark-graphite',
  'midnight-blue',
  'deep-purple',
  'forest-green',
  'warm-cream',
  'soft-white',
  'light-gray',
  'ocean-blue',
  'lavender',
  'sand',
]);
export type BackgroundPreset = z.infer<typeof BackgroundPresetSchema>;

export interface PresetDefinition {
  label: string;
  kind: 'solid' | 'gradient';
  color?: string;
  from?: string;
  to?: string;
  angleDeg?: number;
  surface: 'light' | 'dark';
}

export const BACKGROUND_PRESETS: Record<BackgroundPreset, PresetDefinition> = {
  'dark-graphite': { label: 'Dark Graphite', kind: 'solid', color: '#1b1d21', surface: 'dark' },
  'midnight-blue': { label: 'Midnight Blue', kind: 'gradient', from: '#0b1b33', to: '#132a4a', angleDeg: 160, surface: 'dark' },
  'deep-purple': { label: 'Deep Purple', kind: 'gradient', from: '#1d1230', to: '#2f1b4d', angleDeg: 160, surface: 'dark' },
  'forest-green': { label: 'Forest Green', kind: 'solid', color: '#13251b', surface: 'dark' },
  'warm-cream': { label: 'Warm Cream', kind: 'solid', color: '#f6efe1', surface: 'light' },
  'soft-white': { label: 'Soft White', kind: 'solid', color: '#fbfbfa', surface: 'light' },
  'light-gray': { label: 'Light Gray', kind: 'solid', color: '#eceef1', surface: 'light' },
  'ocean-blue': { label: 'Ocean Blue', kind: 'gradient', from: '#e6f1fb', to: '#cfe4f7', angleDeg: 160, surface: 'light' },
  lavender: { label: 'Lavender', kind: 'solid', color: '#efe9fb', surface: 'light' },
  sand: { label: 'Sand', kind: 'solid', color: '#eee4d3', surface: 'light' },
};

export const BackgroundSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('inherit') }),
  z.object({ kind: z.literal('preset'), presetId: BackgroundPresetSchema, opacity: OpacitySchema }),
  z.object({ kind: z.literal('solid'), color: HexSchema, opacity: OpacitySchema }),
  z.object({
    kind: z.literal('gradient'),
    from: HexSchema,
    to: HexSchema,
    angleDeg: z.number().min(0).max(360).default(180),
    opacity: OpacitySchema,
  }),
]);
export type Background = z.infer<typeof BackgroundSchema>;

/** Resolves inheritance and returns a style object, never a CSS string. */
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
