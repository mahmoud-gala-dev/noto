/**
 * What text each uploaded file holds, kept beside the notes.
 *
 * A file is stored the moment it is dropped in; reading its text is a second
 * job that runs on its own, so an upload never waits for it. The result lands in
 * one preference record keyed by attachment id, which both storage backends
 * already keep, so a file's text survives a reload and a sync of the settings.
 */

import type { StorePort } from '@noto/storage';
import { extractFileText, extractionKindFor, type ExtractionKind } from './extract';

export type FileTextState = 'pending' | 'ready' | 'empty' | 'failed';

export interface FileTextEntry {
  state: FileTextState;
  text: string;
  kind: ExtractionKind | null;
  pages: number | null;
  recognised: boolean;
  updatedAt: number;
}

export type FileTextIndex = Record<string, FileTextEntry>;

const KEY = 'fileTextIndex';

/** Files whose text is worth reading at all: a zip or a font has none. */
export function isIndexableFile(mimeType: string, filename: string): boolean {
  return extractionKindFor(mimeType, filename) !== null;
}

export async function loadFileTextIndex(store: StorePort): Promise<FileTextIndex> {
  const stored = await store.getPreference<FileTextIndex>(KEY).catch(() => null);
  return stored && typeof stored === 'object' ? stored : {};
}

export async function saveFileTextIndex(store: StorePort, index: FileTextIndex): Promise<void> {
  await store.setPreference(KEY, index).catch(() => undefined);
}

/**
 * Reads one file and returns its entry. The caller decides when to run it and
 * where the entry is kept, so the same function serves an upload and a backfill.
 */
export async function readFileText(
  store: StorePort,
  attachment: { id: string; filename: string; mimeType: string },
): Promise<FileTextEntry> {
  const now = Date.now();
  if (!isIndexableFile(attachment.mimeType, attachment.filename)) {
    return { state: 'empty', text: '', kind: null, pages: null, recognised: false, updatedAt: now };
  }
  const bytes = await store.getAttachmentBytes(attachment.id).catch(() => null);
  if (!bytes || bytes.length === 0) {
    return { state: 'failed', text: '', kind: null, pages: null, recognised: false, updatedAt: now };
  }
  try {
    // A recogniser that never answers must not leave the file looking busy.
    const extraction = await Promise.race([
      extractFileText(bytes, attachment.mimeType, attachment.filename),
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 150_000)),
    ]);
    if (!extraction) {
      return { state: 'empty', text: '', kind: null, pages: null, recognised: false, updatedAt: now };
    }
    const text = extraction.text.trim();
    return {
      state: text.length > 0 ? 'ready' : 'empty',
      text,
      kind: extraction.kind,
      pages: extraction.pages,
      recognised: extraction.recognised,
      updatedAt: now,
    };
  } catch {
    return { state: 'failed', text: '', kind: null, pages: null, recognised: false, updatedAt: now };
  }
}
