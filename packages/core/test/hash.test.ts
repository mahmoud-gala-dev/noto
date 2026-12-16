import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { sha256Hex } from '@noto/core';

const nodeHash = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

describe('sha256Hex', () => {
  it('agrees with node:crypto across block boundaries', () => {
    for (const size of [0, 1, 3, 55, 56, 63, 64, 65, 119, 128, 1000, 70000]) {
      const bytes = new Uint8Array(size);
      for (let i = 0; i < size; i += 1) bytes[i] = (i * 31 + 7) % 256;
      expect(sha256Hex(bytes)).toBe(nodeHash(bytes));
    }
  });

  it('hashes UTF-8 text the way everyone else does', () => {
    expect(sha256Hex(new TextEncoder().encode('noto'))).toBe(nodeHash(new TextEncoder().encode('noto')));
    expect(sha256Hex(new TextEncoder().encode('مرحبا'))).toBe(nodeHash(new TextEncoder().encode('مرحبا')));
  });
});
