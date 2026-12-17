import type { StorePort } from '@noto/storage';
import { opfsAvailable, putFile, readFile, removeFile } from './opfs';

/**
 * The store, with the uploaded files kept in the browser's file system.
 *
 * Every caller already asks the store for a file's bytes, so this wraps the
 * store instead of changing them: a file that is in OPFS is read from there, a
 * file still in the database is moved the first time it is read, and a browser
 * without OPFS keeps working exactly as before. A copy is only dropped from the
 * database after the file system has taken it.
 */

const KEY_PREFIX = 'att-';

export function wrapStoreWithOpfs(store: StorePort): StorePort {
  let availability: Promise<boolean> | null = null;
  const available = () => (availability ??= opfsAvailable().catch(() => false));

  return new Proxy(store, {
    get(target, property, receiver) {
      if (property === 'getAttachmentBytes') {
        return async (id: string): Promise<Uint8Array | null> => {
          if (await available()) {
            const fromFileSystem = await readFile(KEY_PREFIX + id);
            if (fromFileSystem) return fromFileSystem;
          }
          const bytes = await target.getAttachmentBytes(id);
          // The first read of an older file is when it moves, not the startup.
          if (bytes && bytes.byteLength > 0 && (await available())) {
            if (await putFile(KEY_PREFIX + id, bytes)) {
              await target.dropAttachmentBytes?.(id).catch(() => undefined);
            }
          }
          return bytes;
        };
      }
      if (property === 'addAttachment') {
        return async (input: Parameters<StorePort['addAttachment']>[0]) => {
          const record = await target.addAttachment(input);
          if (await available()) {
            if (await putFile(KEY_PREFIX + record.id, input.bytes)) {
              await target.dropAttachmentBytes?.(record.id).catch(() => undefined);
            }
          }
          return record;
        };
      }
      if (property === 'deleteAttachment') {
        return async (id: string) => {
          if (await available()) await removeFile(KEY_PREFIX + id);
          return target.deleteAttachment(id);
        };
      }
      const value = Reflect.get(target, property, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}
