import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SqliteStore } from '@noto/storage/sqlite';
import { runStoreConformance, type Harness } from './conformance.js';

const makeHarness = async (): Promise<Harness> => {
  const path = join(tmpdir(), `noto-test-${randomUUID()}.db`);
  return {
    store: new SqliteStore(path),
    reopen: async () => new SqliteStore(path),
    cleanup: async () => {
      for (const suffix of ['', '-wal', '-shm']) {
        await rm(path + suffix, { force: true });
      }
    },
  };
};

runStoreConformance('sqlite', makeHarness);
