/**
 * How an image sits in the note: how wide it is and where it lines up.
 *
 * The note is markdown, so the settings live in the reference itself, as the
 * title markdown already allows: `![alt](attachment:ID "w=50 align=center")`.
 * A reference without a title is an image at its natural width, lined up with
 * the text, which is what every note written before this reads as.
 */

export type ImageAlign = 'start' | 'center' | 'end';

export interface ImageMeta {
  /** Share of the text column, 10 to 100, or null for the natural width. */
  width: number | null;
  align: ImageAlign | null;
}

export const IMAGE_REFERENCE = /^!\[([^\]]*)\]\(attachment:([A-Za-z0-9]{10,40})(?:\s+"([^"]*)")?\)$/;

const WIDTHS = [25, 50, 75, 100];

export function parseImageMeta(title: string | undefined | null): ImageMeta {
  const text = title ?? '';
  const width = /(?:^|\s)w=(\d{1,3})(?:%|\b)/.exec(text);
  const align = /(?:^|\s)align=(start|center|end|left|right)\b/.exec(text);
  const raw = width ? Number(width[1]) : null;
  const normalized: ImageAlign | null = align
    ? align[1] === 'left'
      ? 'start'
      : align[1] === 'right'
        ? 'end'
        : (align[1] as ImageAlign)
    : null;
  return {
    width: raw !== null && raw >= 10 && raw <= 100 ? raw : null,
    align: normalized,
  };
}

/** The title that carries the settings, or null when there is nothing to say. */
export function imageTitle(meta: ImageMeta): string | null {
  const parts: string[] = [];
  if (meta.width) parts.push(`w=${WIDTHS.includes(meta.width) ? meta.width : Math.round(meta.width)}`);
  if (meta.align) parts.push(`align=${meta.align}`);
  return parts.length > 0 ? parts.join(' ') : null;
}

/** One image reference line, with its settings when it has any. */
export function imageMarkdown(alt: string, attachmentId: string, meta: ImageMeta): string {
  const title = imageTitle(meta);
  const suffix = title ? ` "${title}"` : '';
  return `![${alt}](attachment:${attachmentId}${suffix})`;
}

/** The same reference with one setting changed, which is what a control does. */
export function withImageMeta(markdown: string, patch: Partial<ImageMeta>): string {
  const match = IMAGE_REFERENCE.exec(markdown.trim());
  if (!match) return markdown;
  const meta = { ...parseImageMeta(match[3]), ...patch };
  return imageMarkdown(match[1] ?? '', match[2] ?? '', meta);
}

export const IMAGE_WIDTH_CHOICES = WIDTHS;
