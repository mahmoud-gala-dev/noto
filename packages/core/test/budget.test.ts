import { describe, expect, it } from 'vitest';
import { fitsBudget, MAX_ATTACHMENT_BYTES, MAX_TOTAL_ATTACHMENT_BYTES } from '../src/media';

describe('attachment budget', () => {
  it('allows a file that lands exactly on the total', () => {
    expect(fitsBudget(MAX_TOTAL_ATTACHMENT_BYTES - 1024, 1024)).toBe(true);
  });

  it('refuses a file that would push past the total', () => {
    expect(fitsBudget(MAX_TOTAL_ATTACHMENT_BYTES - 1024, 1025)).toBe(false);
  });

  it('keeps the per-file cap below the document total', () => {
    expect(MAX_ATTACHMENT_BYTES).toBeLessThan(MAX_TOTAL_ATTACHMENT_BYTES);
  });
});
