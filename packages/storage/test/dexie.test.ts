import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { randomUUID } from 'node:crypto';
import { DexieStore } from '@noto/storage/dexie';
import { runStoreConformance, type Harness } from './conformance.js';

const makeHarness = async (): Promise<Harness> => {
  const name = `noto-test-${randomUUID()}`;
  return {
    store: new DexieStore(name),
    reopen: async () => new DexieStore(name),
    cleanup: async () => {
      await Dexie.delete(name);
    },
  };
};

runStoreConformance('dexie', makeHarness);
