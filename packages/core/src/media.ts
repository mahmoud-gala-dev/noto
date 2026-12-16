/**
 * What a document is allowed to hold besides text: images, YouTube embeds,
 * links and files.
 *
 * Every entry point here assumes the input is hostile. A type is decided by the
 * bytes, never by a filename or a MIME header; a link is checked against a
 * scheme allowlist; a YouTube address is parsed rather than trusted; and a file
 * name is reduced to a base name before it is stored.
 */

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;
/** The whole document's budget, so one file cannot fill the store. */
export const MAX_TOTAL_ATTACHMENT_BYTES = 200 * 1024 * 1024;

/** Whether one more file fits the document's total budget. */
export function fitsBudget(usedBytes: number, incomingBytes: number): boolean {
  return usedBytes + incomingBytes <= MAX_TOTAL_ATTACHMENT_BYTES;
}

export type ImageMime = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';

const startsWith = (bytes: Uint8Array, signature: readonly number[], offset = 0): boolean =>
  signature.every((value, index) => bytes[offset + index] === value);

/**
 * The image types the editor will render, decided from magic bytes. SVG is not
 * on the list on purpose: it is a document that can carry script, so it is never
 * rendered from user input.
 */
export function sniffImageType(bytes: Uint8Array): ImageMime | null {
  if (bytes.length < 12) return null;
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(bytes, [0x47, 0x49, 0x46, 0x38])) return 'image/gif';
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp';
  return null;
}

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'www.youtu.be',
]);

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

export interface YouTubeEmbed {
  id: string;
  /** Privacy-preserving host, no cookies until the viewer presses play. */
  embedUrl: string;
  watchUrl: string;
}

/**
 * Parses a YouTube address into an embed. Anything that is not a plain video
 * address on a known host is rejected rather than guessed at: no playlists, no
 * channels, no `javascript:` dressed as a video, no extra query parameters
 * carried into the iframe.
 */
export function parseYouTubeUrl(input: string): YouTubeEmbed | null {
  const text = input.trim();
  if (text.length === 0 || text.length > 2048) return null;
  let url: URL;
  try {
    url = new URL(text.includes('://') ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const host = url.hostname.toLowerCase();
  if (!YOUTUBE_HOSTS.has(host)) return null;

  let id: string | null = null;
  if (host.endsWith('youtu.be')) {
    id = url.pathname.split('/').filter(Boolean)[0] ?? null;
  } else {
    const segments = url.pathname.split('/').filter(Boolean);
    if (segments[0] === 'watch') id = url.searchParams.get('v');
    else if (segments[0] === 'shorts' || segments[0] === 'embed' || segments[0] === 'live') id = segments[1] ?? null;
    else if (segments[0] === 'v') id = segments[1] ?? null;
  }
  if (!id || !YOUTUBE_ID.test(id)) return null;
  return {
    id,
    embedUrl: `https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1`,
    watchUrl: `https://www.youtube.com/watch?v=${id}`,
  };
}

/** The embed address for an id that has already been validated. */
export function youtubeEmbedFor(id: string): string {
  return `https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1`;
}

/** The attachment a markdown image points at, if it points at one. */
export const ATTACHMENT_SRC = /^attachment:([A-Za-z0-9]{10,40})$/;

const LINK_SCHEMES = new Set(['http:', 'https:', 'mailto:']);

/** Only these schemes ever reach an anchor or `window.open`. */
export function isSafeLinkHref(href: string): boolean {
  const text = href.trim();
  if (text.length === 0 || text.length > 2048) return false;
  if (/^[a-z][a-z0-9+.-]*:/i.test(text) === false) return true; // a relative path
  try {
    return LINK_SCHEMES.has(new URL(text).protocol);
  } catch {
    return false;
  }
}

/** A stored file name is a base name: no directories, no control characters. */
export function safeAttachmentName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? 'file';
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/^\.+/, '')
    .replace(/\s+/g, ' ')
    .trim();
  const capped = cleaned.slice(0, 120);
  return capped.length > 0 ? capped : 'file';
}

/** Content-addressed: the same bytes always land on the same key. */
export function attachmentStorageKey(sha256: string, name: string): string {
  const safe = safeAttachmentName(name).replace(/[^A-Za-z0-9._-]/g, '_');
  return `${sha256}/${safe}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
