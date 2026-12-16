/**
 * Where the sync backend's address comes from, and the one check that matters
 * about the key.
 *
 * The address and the anon key are read at runtime from a config object the app
 * passes in, never compiled into the bundle and never committed. The anon key is
 * meant to ship to the browser; a service_role key is not, and it must never
 * reach a client at all. Rather than trust the label someone typed, the key's own
 * JWT payload is read: a token claiming the service_role role is refused here, so
 * a mistake in configuration fails loudly instead of granting every row to every
 * visitor.
 */

export interface SyncConfigInput {
  url?: string | null;
  anonKey?: string | null;
}

export type SyncConfig =
  | { enabled: false; reason: 'missing' }
  | { enabled: true; url: string; anonKey: string };

const decodeSegment = (segment: string): unknown => {
  const normalised = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalised.padEnd(normalised.length + ((4 - (normalised.length % 4)) % 4), '=');
  const json =
    typeof atob === 'function'
      ? atob(padded)
      : Buffer.from(padded, 'base64').toString('binary');
  return JSON.parse(json) as unknown;
};

/** The `role` claim of a JWT, or null when the token is not a readable JWT. */
export function tokenRole(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const payload = decodeSegment(parts[1]) as { role?: unknown };
    return typeof payload.role === 'string' ? payload.role : null;
  } catch {
    return null;
  }
}

/**
 * Validate the config. Throws on a key that must never be in a client, and on a
 * URL that is not https, so a misconfiguration cannot quietly ship.
 */
export function readSyncConfig(input: SyncConfigInput): SyncConfig {
  const url = (input.url ?? '').trim();
  const anonKey = (input.anonKey ?? '').trim();
  if (!url || !anonKey) return { enabled: false, reason: 'missing' };

  if (!url.startsWith('https://')) {
    throw new Error('sync url must be https');
  }
  const role = tokenRole(anonKey);
  if (role === 'service_role') {
    throw new Error('refusing a service_role key in the client');
  }
  return { enabled: true, url: url.replace(/\/$/, ''), anonKey };
}
