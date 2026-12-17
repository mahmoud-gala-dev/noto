/**
 * The weekly backup to a folder on the disk.
 *
 * The browser keeps a handle to the folder the user picked, and the handle
 * survives a reload, but the permission to write into it does not: after a
 * restart the handle comes back asking. Nothing here writes on its own; the app
 * asks for the permission from a click, and this module only reports what the
 * folder currently allows.
 */

export type BackupPermission = 'granted' | 'prompt' | 'denied' | 'unsupported';

/** A week, the cadence the backup runs on. */
export const BACKUP_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;

export const BACKUP_FOLDER_KEY = 'backupFolder';
export const BACKUP_LAST_KEY = 'backupLastAt';

interface DirectoryHandleLike {
  name: string;
  queryPermission?(descriptor: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission?(descriptor: { mode: 'readwrite' }): Promise<PermissionState>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileHandleLike>;
}

interface FileHandleLike {
  createWritable(): Promise<{ write(data: Blob | ArrayBuffer | Uint8Array): Promise<void>; close(): Promise<void> }>;
}

export function supportsBackup(): boolean {
  return typeof window !== 'undefined' && typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';
}

/** Asks for a folder. Only works from a click, so the app calls it from one. */
export async function pickBackupFolder(): Promise<FileSystemDirectoryHandle | null> {
  const picker = (window as unknown as { showDirectoryPicker?: (options?: { mode?: string; id?: string }) => Promise<FileSystemDirectoryHandle> })
    .showDirectoryPicker;
  if (!picker) return null;
  try {
    return await picker({ mode: 'readwrite', id: 'noto-backup' });
  } catch {
    // The picker throws when it is dismissed, which is not a failure to report.
    return null;
  }
}

/** What the folder allows right now, without asking anything. */
export async function backupPermission(handle: FileSystemDirectoryHandle | null): Promise<BackupPermission> {
  if (!supportsBackup()) return 'unsupported';
  if (!handle) return 'denied';
  const directory = handle as unknown as DirectoryHandleLike;
  if (!directory.queryPermission) return 'prompt';
  try {
    const state = await directory.queryPermission({ mode: 'readwrite' });
    return state === 'granted' ? 'granted' : state === 'denied' ? 'denied' : 'prompt';
  } catch {
    return 'prompt';
  }
}

/** Asks the user to let the app write into the folder again. Needs a click. */
export async function requestBackupPermission(handle: FileSystemDirectoryHandle | null): Promise<BackupPermission> {
  if (!handle) return 'denied';
  const directory = handle as unknown as DirectoryHandleLike;
  if (!directory.requestPermission) return 'prompt';
  try {
    const state = await directory.requestPermission({ mode: 'readwrite' });
    return state === 'granted' ? 'granted' : state === 'denied' ? 'denied' : 'prompt';
  } catch {
    return 'prompt';
  }
}

/** Writes one file into the folder, replacing a file of the same name. */
export async function writeBackupFile(
  handle: FileSystemDirectoryHandle,
  name: string,
  bytes: Uint8Array,
): Promise<void> {
  const directory = handle as unknown as DirectoryHandleLike;
  const file = await directory.getFileHandle(name, { create: true });
  const writable = await file.createWritable();
  try {
    await writable.write(new Blob([bytes as unknown as BlobPart], { type: 'application/zip' }));
  } finally {
    await writable.close();
  }
}

/** Whether a backup is owed: no last time, or a week has passed since it. */
export function backupDue(lastAt: number | null, now = Date.now()): boolean {
  if (!lastAt) return true;
  return now - lastAt >= BACKUP_INTERVAL_MS;
}

/** The archive's name in the folder, one per day, so a week's copy never collides. */
export function backupFileName(now = new Date()): string {
  const stamp = now.toISOString().slice(0, 10);
  return `noto-backup-${stamp}.zip`;
}
