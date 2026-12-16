import { describe, expect, it } from 'vitest';
import { needsRefresh, SupabaseAuth, SupabaseTransport, type SupabaseSession } from '../src/index';

const config = { url: 'https://demo.supabase.co', anonKey: 'anon-key' };

const jwt = (payload: Record<string, unknown>): string =>
  ['eyJhbGciOiJIUzI1NiJ9', Buffer.from(JSON.stringify(payload)).toString('base64url'), 'sig'].join('.');

const session: SupabaseSession = {
  accessToken: jwt({ sub: 'user-1', email: 'a@b.c' }),
  refreshToken: 'refresh-1',
  userId: 'user-1',
  email: 'a@b.c',
  expiresAt: Date.now() + 3600_000,
};

interface Call {
  url: string;
  method: string;
  body: unknown;
  headers: Record<string, string>;
}

const fakeFetch = (handlers: ((call: Call) => Response | null)[]) => {
  const calls: Call[] = [];
  const impl = async (url: string, init?: RequestInit): Promise<Response> => {
    const call: Call = {
      url,
      method: init?.method ?? 'GET',
      body: init?.body ? JSON.parse(String(init.body)) : null,
      headers: (init?.headers as Record<string, string>) ?? {},
    };
    calls.push(call);
    for (const handler of handlers) {
      const response = handler(call);
      if (response) return response;
    }
    return new Response('{}', { status: 200 });
  };
  return { impl, calls };
};

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('SupabaseAuth', () => {
  it('turns a password grant into a session with the user id from the token', async () => {
    const { impl } = fakeFetch([
      () => json({ access_token: session.accessToken, refresh_token: 'r', expires_in: 3600, user: { email: 'a@b.c' } }),
    ]);
    const auth = new SupabaseAuth(config, impl);
    const result = await auth.signIn('a@b.c', 'secret');
    expect(result).toMatchObject({ userId: 'user-1', email: 'a@b.c', refreshToken: 'r' });
  });

  it('reports sign-up that needs email confirmation instead of pretending it signed in', async () => {
    const { impl } = fakeFetch([() => json({ user: { id: 'user-1' } })]);
    const auth = new SupabaseAuth(config, impl);
    const result = await auth.signUp('a@b.c', 'secret');
    expect(result.needsConfirmation).toBe(true);
    expect(result.session).toBeNull();
  });

  it('surfaces the server message when a sign-in is refused', async () => {
    const { impl } = fakeFetch([() => json({ error_description: 'Invalid login credentials' }, 400)]);
    const auth = new SupabaseAuth(config, impl);
    await expect(auth.signIn('a@b.c', 'wrong')).rejects.toThrow(/Invalid login credentials/);
  });
});

describe('SupabaseTransport', () => {
  const operation = (over: Record<string, unknown> = {}) => ({
    id: 'op-1',
    deviceId: 'device-1',
    entity: 'document_body' as const,
    entityId: 'doc-1',
    op: 'upsert' as const,
    baseRev: 3,
    payload: { text: 'hello', format: 'text' },
    createdAt: Date.parse('2026-12-16T12:00:00Z'),
    ...over,
  });

  it('accepts a body write when the compare-and-set matches a row', async () => {
    const { impl, calls } = fakeFetch([
      (call) => (call.url.includes('noto_devices') ? json([{ id: 'device-uuid' }]) : null),
      (call) => (call.url.includes('noto_bodies') ? json([{ rev: 4 }]) : null),
      (call) => (call.url.includes('noto_operations') ? new Response(null, { status: 201 }) : null),
    ]);
    const transport = new SupabaseTransport(config, session, impl);
    await transport.ensureDevice('key-1', 'Chrome', 'web');
    const result = await transport.push([operation()]);
    expect(result.accepted).toEqual(['op-1']);
    expect(result.conflicts).toEqual([]);
    const patch = calls.find((call) => call.method === 'PATCH');
    expect(patch?.url).toContain('rev=eq.3');
    expect((patch?.body as { rev: number }).rev).toBe(4);
  });

  it('reports a conflict with the server revision when the update matches nothing', async () => {
    const { impl } = fakeFetch([
      (call) => (call.url.includes('noto_devices') ? json([{ id: 'device-uuid' }]) : null),
      (call) => (call.method === 'PATCH' ? json([]) : null),
      (call) => (call.url.includes('noto_bodies?select=rev') ? json([{ rev: 9 }]) : null),
    ]);
    const transport = new SupabaseTransport(config, session, impl);
    await transport.ensureDevice('key-1', 'Chrome', 'web');
    const result = await transport.push([operation()]);
    expect(result.accepted).toEqual([]);
    expect(result.conflicts).toEqual([{ id: 'op-1', entityId: 'doc-1', serverRev: 9 }]);
  });

  it('creates the body when the server has no row yet, instead of inventing a conflict', async () => {
    const { impl, calls } = fakeFetch([
      (call) => (call.url.includes('noto_devices') ? json([{ id: 'device-uuid' }]) : null),
      (call) => (call.method === 'PATCH' ? json([]) : null),
      (call) => (call.url.includes('noto_bodies?select=rev') ? json([]) : null),
      (call) => (call.method === 'POST' && call.url.endsWith('/noto_bodies') ? json([{ rev: 4 }]) : null),
      (call) => (call.url.includes('noto_operations') ? new Response(null, { status: 201 }) : null),
    ]);
    const transport = new SupabaseTransport(config, session, impl);
    await transport.ensureDevice('key-1', 'Chrome', 'web');
    const result = await transport.push([operation()]);
    expect(result.conflicts).toEqual([]);
    expect(result.accepted).toEqual(['op-1']);
    expect(calls.some((call) => call.method === 'POST' && call.url.endsWith('/noto_bodies'))).toBe(true);
  });

  it('treats a duplicate operation log as success, so a retry is safe', async () => {
    const { impl } = fakeFetch([
      (call) => (call.url.includes('noto_devices') ? json([{ id: 'device-uuid' }]) : null),
      (call) => (call.url.includes('noto_documents') ? new Response(null, { status: 201 }) : null),
      (call) => (call.url.includes('noto_operations') ? new Response(null, { status: 409 }) : null),
    ]);
    const transport = new SupabaseTransport(config, session, impl);
    await transport.ensureDevice('key-1', 'Chrome', 'web');
    const result = await transport.push([operation({ entity: 'document', payload: { title: 'T' } })]);
    expect(result.accepted).toEqual(['op-1']);
  });

  it('records a transport failure against the operation instead of throwing', async () => {
    const { impl } = fakeFetch([
      (call) => (call.url.includes('noto_devices') ? json([{ id: 'device-uuid' }]) : null),
      (call) => (call.url.includes('noto_bodies') ? new Response('{}', { status: 500 }) : null),
    ]);
    const transport = new SupabaseTransport(config, session, impl);
    await transport.ensureDevice('key-1', 'Chrome', 'web');
    const result = await transport.push([operation()]);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].message).toContain('500');
  });

  it('pulls operations after a cursor and returns the newest one as the next cursor', async () => {
    const { impl } = fakeFetch([
      (call) => (call.url.includes('noto_devices?select=id,name') ? json([{ id: 'device-2', name: 'Kitchen laptop' }]) : null),
      () =>
        json([
          {
            client_op_id: 'op-2',
            device_id: 'device-2',
            entity: 'document_body',
            entity_id: 'doc-1',
            op: 'upsert',
            base_rev: 4,
            payload: { body: 'from other device' },
            created_at: '2026-12-16T12:00:00Z',
            server_rev: 12,
          },
        ]),
    ]);
    const transport = new SupabaseTransport(config, session, impl);
    const result = await transport.pull('11');
    expect(result.cursor).toBe('12');
    expect(result.operations[0]).toMatchObject({ id: 'op-2', entityId: 'doc-1', serverRev: 12, baseRev: 4, deviceName: 'Kitchen laptop' });
  });

  it('sends the anon key and the session token on every request', async () => {
    const { impl, calls } = fakeFetch([
      () => json([]),
    ]);
    const transport = new SupabaseTransport(config, session, impl);
    await transport.pull(null);
    expect(calls[0].headers.apikey).toBe('anon-key');
    expect(calls[0].headers.authorization).toBe(`Bearer ${session.accessToken}`);
  });
});
