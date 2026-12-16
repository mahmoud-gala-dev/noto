import { describe, expect, it } from 'vitest';
import { needsRefresh, SupabaseAuth, type SupabaseSession } from '../src/index';

const config = { url: 'https://demo.supabase.co', anonKey: 'anon-key' };

const jwt = (payload: Record<string, unknown>): string =>
  ['eyJhbGciOiJIUzI1NiJ9', Buffer.from(JSON.stringify(payload)).toString('base64url'), 'sig'].join('.');

const session: SupabaseSession = {
  accessToken: jwt({ sub: 'user-1', email: 'a@b.c' }),
  refreshToken: 'refresh-1',
  userId: 'user-1',
  email: 'a@b.c',
  expiresAt: Date.now() + 30 * 60 * 1000,
};

const respond = (body: unknown, status = 200) => async (): Promise<Response> =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('needsRefresh', () => {
  it('is false while the token has more than the skew left', () => {
    expect(needsRefresh(session)).toBe(false);
  });

  it('is true inside the five minute window', () => {
    expect(needsRefresh({ ...session, expiresAt: Date.now() + 60 * 1000 })).toBe(true);
  });

  it('is true for a token that already expired', () => {
    expect(needsRefresh({ ...session, expiresAt: Date.now() - 1000 })).toBe(true);
  });
});

describe('refreshing a session', () => {
  it('returns a usable session from the refresh token', async () => {
    const auth = new SupabaseAuth(
      config,
      respond({ access_token: jwt({ sub: 'user-1' }), refresh_token: 'refresh-2', expires_in: 3600 }),
    );
    const next = await auth.refresh({ ...session, expiresAt: Date.now() - 1000 });
    expect(next.refreshToken).toBe('refresh-2');
    expect(needsRefresh(next)).toBe(false);
  });

  it('surfaces a refused refresh instead of pretending it worked', async () => {
    const auth = new SupabaseAuth(config, respond({ error: 'invalid_grant', error_description: 'Invalid Refresh Token' }, 400));
    await expect(auth.refresh({ ...session, expiresAt: Date.now() - 1000 })).rejects.toThrow(/Invalid Refresh Token/);
  });
});
