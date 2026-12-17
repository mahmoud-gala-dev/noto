import type { StorePort } from '@noto/storage';
import { DexieStore } from '@noto/storage/dexie';
import { IpcStore } from './ipc-store';
import { wrapStoreWithOpfs } from './file-bytes';

export interface StoreBundle {
  store: StorePort;
  platform: 'web' | 'desktop';
  windowControls?: {
    minimize: () => void;
    maximize: () => void;
    close: () => void;
  };
}

/** One renderer, two backends: the bridge decides which store it gets. */
export function createStore(): StoreBundle {
  const bridge = typeof window !== 'undefined' ? window.noto : undefined;
  if (bridge) {
    return {
      store: new IpcStore((method, args) => bridge.invoke(method, args)),
      platform: 'desktop',
      windowControls: {
        minimize: () => bridge.minimize(),
        maximize: () => bridge.maximize(),
        close: () => bridge.close(),
      },
    };
  }
  // On the web the uploaded files live in the browser's own file system.
  return { store: wrapStoreWithOpfs(new DexieStore('noto')), platform: 'web' };
}
