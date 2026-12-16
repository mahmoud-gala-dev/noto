import { describe, expect, it } from 'vitest';
import { readSyncConfig, tokenRole } from '../src/index';

const jwt = (payload: Record<string, unknown>): string =>
  ['eyJhbGciOiJIUzI1NiJ9', Buffer.from(JSON.stringify(payload)).toString('base64url'), 'signature'].join('.');

describe('tokenRole', () => {
  it('reads the role claim out of a jwt payload', () => {
    expect(tokenRole(jwt({ role: 'anon' }))).toBe('anon');
    expect(tokenRole(jwt({ role: 'service_role' }))).toBe('service_role');
  });

  it('returns null for something that is not a jwt', () => {
    expect(tokenRole('not-a-token')).toBeNull();
    expect(tokenRole('a.b')).toBeNull();
  });
});

describe('readSyncConfig', () => {
  it('stays disabled when the url or key is missing', () => {
    expect(readSyncConfig({})).toEqual({ enabled: false, reason: 'missing' });
    expect(readSyncConfig({ url: 'https://example.supabase.co' })).toEqual({ enabled: false, reason: 'missing' });
  });

  it('accepts an https project with an anon key and trims a trailing slash', () => {
    const config = readSyncConfig({ url: 'https://abc.supabase.co/', anonKey: jwt({ role: 'anon' }) });
    expect(config).toMatchObject({ enabled: true, url: 'https://abc.supabase.co' });
  });

  it('refuses a service_role key outright', () => {
    expect(() => readSyncConfig({ url: 'https://abc.supabase.co', anonKey: jwt({ role: 'service_role' }) })).toThrow(
      /service_role/,
    );
  });

  it('refuses a plain http url', () => {
    expect(() => readSyncConfig({ url: 'http://abc.supabase.co', anonKey: jwt({ role: 'anon' }) })).toThrow(/https/);
  });
});
