/**
 * A whole workspace in one zip, and the way back in.
 *
 * The archive is meant to be readable by a person as well as by this app: every
 * note is its own markdown file, every uploaded file keeps its own name, and one
 * manifest says which note a file belongs to. Importing reads that manifest when
 * it is there and falls back to "every markdown file is a note" when it is not,
 * so an archive from an older build or a plain folder of notes still works.
 */

import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

export interface ArchiveFile {
  filename: string;
  mimeType: string;
  bytes: Uint8Array;
}

export interface ArchiveNote {
  id: string;
  title: string;
  editorType: 'plain' | 'rich';
  folder: string | null;
  createdAt: number;
  updatedAt: number;
  text: string;
  files: ArchiveFile[];
}

export interface ArchiveManifest {
  app: 'noto';
  version: 1;
  exportedAt: string;
  notes: {
    id: string;
    title: string;
    editorType: string;
    folder: string | null;
    createdAt: number;
    updatedAt: number;
    note: string;
    files: { name: string; mimeType: string; path: string }[];
  }[];
}

const safeName = (name: string): string =>
  name
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120) || 'note';

const uniqueName = (used: Set<string>, wanted: string): string => {
  if (!used.has(wanted)) {
    used.add(wanted);
    return wanted;
  }
  const dot = wanted.lastIndexOf('.');
  const stem = dot > 0 ? wanted.slice(0, dot) : wanted;
  const tail = dot > 0 ? wanted.slice(dot) : '';
  let index = 2;
  for (;;) {
    const candidate = `${stem}-${index}${tail}`;
    if (!used.has(candidate)) {
      used.add(candidate);
      return candidate;
    }
    index += 1;
  }
};

/** The archive as bytes: a manifest, a markdown file per note, the files beside them. */
export function buildArchive(notes: readonly ArchiveNote[], exportedAt = new Date()): Uint8Array {
  const files: Record<string, Uint8Array> = {};
  const usedNames = new Set<string>();
  const manifest: ArchiveManifest = {
    app: 'noto',
    version: 1,
    exportedAt: exportedAt.toISOString(),
    notes: [],
  };

  for (const note of notes) {
    const base = uniqueName(usedNames, `${safeName(note.title)}.md`);
    files[base] = strToU8(note.text);
    const entry: ArchiveManifest['notes'][number] = {
      id: note.id,
      title: note.title,
      editorType: note.editorType,
      folder: note.folder,
      createdAt: note.createdAt,
      updatedAt: note.updatedAt,
      note: base,
      files: [],
    };
    for (const file of note.files) {
      const path = uniqueName(usedNames, `files/${safeName(file.filename)}`);
      files[path] = file.bytes;
      entry.files.push({ name: file.filename, mimeType: file.mimeType, path });
    }
    manifest.notes.push(entry);
  }

  files['noto-export.json'] = strToU8(JSON.stringify(manifest, null, 2));
  return zipSync(files, { level: 6 });
}

export interface ImportedNote {
  title: string;
  text: string;
  editorType: 'plain' | 'rich';
  files: ArchiveFile[];
}

export interface ImportResult {
  notes: ImportedNote[];
  /** True when the manifest was read, false when the zip was read as plain files. */
  fromManifest: boolean;
}

const decoder = new TextDecoder('utf-8');

/** Notes out of an archive: the manifest when it is there, the markdown otherwise. */
export function readArchive(bytes: Uint8Array): ImportResult {
  const entries = unzipSync(bytes);
  const manifestBytes = entries['noto-export.json'];
  if (manifestBytes) {
    try {
      const manifest = JSON.parse(strFromU8(manifestBytes)) as ArchiveManifest;
      if (Array.isArray(manifest.notes)) {
        const notes: ImportedNote[] = manifest.notes.map((entry) => ({
          title: entry.title || 'note',
          text: entries[entry.note] ? decoder.decode(entries[entry.note] as Uint8Array) : '',
          editorType: entry.editorType === 'rich' ? 'rich' : 'plain',
          files: (entry.files ?? [])
            .filter((file) => entries[file.path] !== undefined)
            .map((file) => ({
              filename: file.name,
              mimeType: file.mimeType || 'application/octet-stream',
              bytes: entries[file.path] as Uint8Array,
            })),
        }));
        return { notes, fromManifest: true };
      }
    } catch {
      // A manifest that cannot be read is no worse than no manifest at all.
    }
  }

  const notes: ImportedNote[] = [];
  for (const [path, data] of Object.entries(entries)) {
    if (path.endsWith('/') || path.startsWith('__MACOSX')) continue;
    const lower = path.toLowerCase();
    if (!lower.endsWith('.md') && !lower.endsWith('.markdown') && !lower.endsWith('.txt')) continue;
    const name = path.split('/').pop() ?? path;
    notes.push({
      title: name.replace(/\.(md|markdown|txt)$/i, ''),
      text: decoder.decode(data),
      editorType: 'plain',
      files: [],
    });
  }
  return { notes, fromManifest: false };
}
