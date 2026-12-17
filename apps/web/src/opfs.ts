/**
 * The uploaded files, kept in the browser's own file system.
 *
 * The Origin Private File System is a real directory the page can write to, and
 * a file can be written and read in chunks instead of as one array in memory.
 * IndexedDB stays the fallback: a browser without OPFS, or a write that fails,
 * keeps the file where it was. A file is only removed from IndexedDB after the
 * copy in OPFS has been written and read back.
 */

const DIRECTORY = 'files';

interface OpfsHandle {
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<OpfsHandle>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<OpfsFileHandle>;
  removeEntry(name: string): Promise<void>;
}

interface OpfsFileHandle {
  createWritable(): Promise<{ write(data: Blob | BufferSource | string): Promise<void>; close(): Promise<void> }>;
  getFile(): Promise<File>;
}

const root = (): Promise<OpfsHandle> | null => {
  const storage = navigator.storage as StorageManager & { getDirectory?: () => Promise<OpfsHandle> };
  return typeof storage?.getDirectory === 'function' ? storage.getDirectory() : null;
};

/** Whether this browser can keep files here at all. */
export async function opfsAvailable(): Promise<boolean> {
  const getRoot = root();
  if (!getRoot) return false;
  try {
    const handle = await getRoot;
    await handle.getDirectoryHandle(DIRECTORY, { create: true });
    return true;
  } catch {
    return false;
  }
}

async function fileHandle(key: string, create: boolean): Promise<OpfsFileHandle | null> {
  const getRoot = root();
  if (!getRoot) return null;
  const handle = await getRoot;
  const directory = await handle.getDirectoryHandle(DIRECTORY, { create });
  try {
    return await directory.getFileHandle(key, { create });
  } catch {
    return null;
  }
}

/** Writes one file in chunks, and reads it back to be sure it landed. */
export async function putFile(key: string, bytes: Uint8Array): Promise<boolean> {
  try {
    const handle = await fileHandle(key, true);
    if (!handle) return false;
    const writable = await handle.createWritable();
    const chunk = 1024 * 1024;
    try {
      for (let offset = 0; offset < bytes.byteLength; offset += chunk) {
        const piece = bytes.subarray(offset, Math.min(offset + chunk, bytes.byteLength));
        // A fresh array of its own, so the writer never sees a view of a shared buffer.
        await writable.write(new Uint8Array(piece).slice().buffer);
      }
    } finally {
      await writable.close();
    }
    const file = await handle.getFile();
    return file.size === bytes.byteLength;
  } catch {
    return false;
  }
}

/** Reads one file back in chunks. */
export async function readFile(key: string): Promise<Uint8Array | null> {
  try {
    const handle = await fileHandle(key, false);
    if (!handle) return null;
    const file = await handle.getFile();
    const stream = file.stream();
    const reader = stream.getReader();
    const parts: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        parts.push(value);
        total += value.byteLength;
      }
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (const part of parts) {
      out.set(part, offset);
      offset += part.byteLength;
    }
    return out;
  } catch {
    return null;
  }
}

export async function removeFile(key: string): Promise<void> {
  try {
    const getRoot = root();
    if (!getRoot) return;
    const handle = await getRoot;
    const directory = await handle.getDirectoryHandle(DIRECTORY, { create: false });
    await directory.removeEntry(key);
  } catch {
    /* nothing there is the same as removed */
  }
}
