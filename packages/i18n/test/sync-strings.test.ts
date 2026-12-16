import { describe, expect, it } from 'vitest';
import { createTranslator } from '../src/index';

const en = createTranslator('en');
const ar = createTranslator('ar');

describe('sync strings', () => {
  it('has every sync key in both languages', () => {
    const keys = [
      'sync.title',
      'sync.statusLocal',
      'sync.statusConfigured',
      'sync.pending',
      'sync.conflicts',
      'sync.noConflicts',
      'sync.keepMine',
      'sync.keepTheirs',
      'sync.keepBoth',
      'sync.mine',
      'sync.theirs',
      'sync.simulate',
      'sync.connect',
      'sync.disconnect',
      'sync.url',
      'sync.key',
    ] as const;
    for (const key of keys) {
      const english = en(key);
      const arabic = ar(key);
      expect(english.length, key).toBeGreaterThan(0);
      expect(arabic.length, key).toBeGreaterThan(0);
      expect(english).not.toBe(key);
      expect(arabic).not.toBe(key);
    }
  });
});
