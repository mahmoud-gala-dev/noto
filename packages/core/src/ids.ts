import { ulid } from 'ulid';

/** Sortable, collision-free across devices, generated without a server. */
export const newId = (): string => ulid();

const ID_PATTERN = /^[0-9A-HJKMNP-TV-Z]{26}$/;

export const isId = (value: unknown): value is string =>
  typeof value === 'string' && ID_PATTERN.test(value);

/** Epoch milliseconds, UTC. The store and the UI both speak this unit. */
export const nowMs = (): number => Date.now();
