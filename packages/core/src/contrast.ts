export type HexColor = string;

export const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

const channel = (hex: HexColor, index: number): number =>
  parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16) / 255;

export function relativeLuminance(hex: HexColor): number {
  const [r, g, b] = [channel(hex, 0), channel(hex, 1), channel(hex, 2)].map((c) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  ) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: HexColor, b: HexColor): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

export interface ReadableText {
  color: HexColor;
  ratio: number;
  meetsMinimum: boolean;
}

/**
 * A chosen text colour wins when it passes; otherwise the caller gets the
 * readable default and the measured ratio, so the UI can say why.
 */
export function readableTextColor(
  background: HexColor,
  preferred?: HexColor,
  minimum = 4.5,
): ReadableText {
  if (preferred && HEX_COLOR.test(preferred)) {
    const ratio = contrastRatio(background, preferred);
    if (ratio >= minimum) return { color: preferred, ratio, meetsMinimum: true };
  }
  const onLight = contrastRatio(background, '#111111');
  const onDark = contrastRatio(background, '#ffffff');
  const color: HexColor = onLight >= onDark ? '#111111' : '#ffffff';
  const ratio = Math.max(onLight, onDark);
  return { color, ratio, meetsMinimum: ratio >= minimum };
}

/**
 * The same colour, moved toward black or white until it clears `minimum`
 * against `background`. Small text in a group's accent colour needs this: the
 * accent is chosen for a stripe, not for 12px type.
 */
export function ensureContrast(foreground: string, background: string, minimum = 4.5): string {
  if (!HEX_COLOR.test(foreground) || !HEX_COLOR.test(background)) return foreground;
  if (contrastRatio(foreground as HexColor, background as HexColor) >= minimum) return foreground;
  const toward = relativeLuminance(background as HexColor) > 0.4 ? '#000000' : '#ffffff';
  const rgb = (hex: string) => [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16));
  const [r, g, b] = rgb(foreground);
  const [tr, tg, tb] = rgb(toward);
  let last = foreground;
  for (let step = 1; step <= 20; step += 1) {
    const t = step / 20;
    last =
      '#' +
      [r + (tr - r) * t, g + (tg - g) * t, b + (tb - b) * t]
        .map((value) => Math.round(value).toString(16).padStart(2, '0'))
        .join('');
    if (contrastRatio(last as HexColor, background as HexColor) >= minimum) return last;
  }
  return last;
}
