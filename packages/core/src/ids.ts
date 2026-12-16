import { monotonicFactory } from 'ulid';

const next = monotonicFactory();

/**
 * Sortable, collision-free across devices, generated without a server.
 * Monotonic within a millisecond, so ids created in the same tick still sort in
 * creation order, which is what the store's tie-break ordering relies on.
 */
export const newId = (): string => next();

const ID_PATTERN = /^[0-9A-HJKMNP-TV-Z]{26}$/;

export const isId = (value: unknown): value is string =>
  typeof value === 'string' && ID_PATTERN.test(value);

/** Epoch milliseconds, UTC. The store and the UI both speak this unit. */
export const nowMs = (): number => Date.now();
