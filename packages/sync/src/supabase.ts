/**
 * The real backend: Supabase over its REST API, with no SDK.
 *
 * Two small clients share one `fetch`: `SupabaseAuth` for email sessions, and
 * `SupabaseTransport` for the sync log. The transport never invents a revision:
 * a body write is a compare-and-set on `rev`, so if another device wrote first
 * the update matches zero rows and comes back as a conflict instead of
 * overwriting the newer text.
 */

import type { SyncEntity, SyncOperation } from '@noto/shared-types';
import type { PullResult, PushResult, RemoteOperation, SyncTransport } from './transport.js';

export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

export interface SupabaseSession {
  accessToken: string;
  refreshToken: string;
  userId: string;
  email: string;
  /** Epoch milliseconds. */
  expiresAt: number;
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const decodeJwt = (token: string): Record<string, unknown> | null => {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const normalised = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalised.padEnd(normalised.length + ((4 - (normalised.length % 4)) % 4), '=');
    const json = typeof atob === 'function' ? atob(padded) : Buffer.from(padded, 'base64').toString('binary');
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
};

interface AuthResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  user?: { id?: string; email?: string };
  error?: string;
  error_description?: string;
  msg?: string;
}

const sessionFrom = (payload: AuthResponse): SupabaseSession => {
  if (!payload.access_token || !payload.refresh_token) {
    throw new Error(payload.error_description ?? payload.msg ?? payload.error ?? 'no session returned');
  }
  const claims = decodeJwt(payload.access_token);
  const userId = (claims?.sub as string | undefined) ?? payload.user?.id ?? '';
  const expiresAt = Date.now() + (payload.expires_in ?? 3600) * 1000;
  return {
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token,
    userId,
    email: payload.user?.email ?? (claims?.email as string | undefined) ?? '',
    expiresAt,
  };
};

/** True when the access token is close enough to expiry to renew it first. */
export function needsRefresh(session: SupabaseSession, skewMs = 5 * 60 * 1000): boolean {
  return session.expiresAt - Date.now() <= skewMs;
}

export class SupabaseAuth {
  constructor(
    private readonly config: SupabaseConfig,
    private readonly fetchImpl: FetchLike = fetch,
  ) {
    // Calling fetch as `this.fetchImpl(...)` would bind `this` to the client and
    // the browser rejects that with "Illegal invocation", so keep it free.
    this.fetchImpl = (input, init) => fetchImpl(input, init);
  }

  private async post(path: string, body: unknown, headers: Record<string, string> = {}): Promise<AuthResponse> {
    const response = await this.fetchImpl(`${this.config.url}/auth/v1/${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        apikey: this.config.anonKey,
        ...headers,
      },
      body: JSON.stringify(body),
    });
    const payload = (await response.json().catch(() => ({}))) as AuthResponse;
    if (!response.ok) {
      throw new Error(payload.error_description ?? payload.msg ?? payload.error ?? `auth failed (${response.status})`);
    }
    return payload;
  }

  async signIn(email: string, password: string): Promise<SupabaseSession> {
    return sessionFrom(await this.post('token?grant_type=password', { email, password }));
  }

  /**
   * A new account either comes back with a session or, when the project requires
   * email confirmation, with just a user. The caller shows the difference rather
   * than pretending sign-up signed in.
   */
  async signUp(email: string, password: string): Promise<{ session: SupabaseSession | null; needsConfirmation: boolean }> {
    const payload = await this.post('signup', { email, password });
    if (!payload.access_token) return { session: null, needsConfirmation: true };
    return { session: sessionFrom(payload), needsConfirmation: false };
  }

  async refresh(session: SupabaseSession): Promise<SupabaseSession> {
    return sessionFrom(await this.post('token?grant_type=refresh_token', { refresh_token: session.refreshToken }));
  }

  async signOut(session: SupabaseSession): Promise<void> {
    await this.post('logout', {}, { authorization: `Bearer ${session.accessToken}` }).catch(() => undefined);
  }
}

interface OperationRow {
  client_op_id: string;
  device_id: string;
  entity: SyncEntity;
  entity_id: string;
  op: 'upsert' | 'delete';
  base_rev: number | null;
  payload: unknown;
  created_at: string;
  server_rev: number;
}

const nowIso = (): string => new Date().toISOString();

export class SupabaseTransport implements SyncTransport {
  readonly name = 'supabase';
  private deviceId: string | null = null;

  constructor(
    private readonly config: SupabaseConfig,
    private readonly session: SupabaseSession,
    private readonly fetchImpl: FetchLike = fetch,
  ) {
    this.fetchImpl = (input, init) => fetchImpl(input, init);
  }

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    return {
      apikey: this.config.anonKey,
      authorization: `Bearer ${this.session.accessToken}`,
      'content-type': 'application/json',
      ...extra,
    };
  }

  private async rest(path: string, init: RequestInit = {}): Promise<Response> {
    return this.fetchImpl(`${this.config.url}/rest/v1/${path}`, {
      ...init,
      headers: this.headers((init.headers as Record<string, string>) ?? {}),
    });
  }

  /** The device row this session writes under, created once per device key. */
  async ensureDevice(deviceKey: string, name: string, platform: 'web' | 'windows'): Promise<string> {
    if (this.deviceId) return this.deviceId;
    const response = await this.rest('noto_devices?on_conflict=user_id,device_key&select=id', {
      method: 'POST',
      headers: { prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify([
        { user_id: this.session.userId, device_key: deviceKey, name, platform, last_seen_at: nowIso() },
      ]),
    });
    if (!response.ok) throw new Error(`device registration failed (${response.status})`);
    const rows = (await response.json()) as { id: string }[];
    if (!rows[0]?.id) throw new Error('device registration returned no id');
    this.deviceId = rows[0].id;
    return this.deviceId;
  }

  /** Read the stored body revision, used to explain a conflict and to rebase. */
  private async currentRev(documentId: string): Promise<number> {
    const response = await this.rest(`noto_bodies?select=rev&document_id=eq.${encodeURIComponent(documentId)}&limit=1`);
    if (!response.ok) return 0;
    const rows = (await response.json()) as { rev: number }[];
    return rows[0]?.rev ?? 0;
  }

  private async pushBody(operation: RemoteOperation): Promise<'accepted' | number> {
    const payload = (operation.payload ?? {}) as { text?: string; body?: string; richJson?: string | null; format?: string };
    const body = {
      user_id: this.session.userId,
      document_id: operation.entityId,
      body_text: payload.text ?? payload.body ?? '',
      rich_json: payload.richJson ?? null,
      format: payload.format ?? 'text',
      updated_at: nowIso(),
    };
    if (operation.baseRev === null) {
      const created = await this.rest('noto_bodies', {
        method: 'POST',
        headers: { prefer: 'return=representation' },
        body: JSON.stringify([{ ...body, rev: 1 }]),
      });
      if (created.ok) return 'accepted';
      // A duplicate means another device created the body first: that is a conflict.
      return this.currentRev(operation.entityId);
    }
    const patched = await this.rest(
      `noto_bodies?document_id=eq.${encodeURIComponent(operation.entityId)}&rev=eq.${operation.baseRev}&select=rev`,
      {
        method: 'PATCH',
        headers: { prefer: 'return=representation' },
        body: JSON.stringify({ ...body, rev: operation.baseRev + 1 }),
      },
    );
    if (!patched.ok) throw new Error(`body write failed (${patched.status})`);
    const rows = (await patched.json()) as { rev: number }[];
    if (rows.length > 0) return 'accepted';

    const current = await this.currentRev(operation.entityId);
    if (current !== 0) return current;

    // The row does not exist on the server yet, which is what a first push from a
    // device that has been offline looks like. Create it at the next revision
    // instead of reporting a conflict that never happened.
    const created = await this.rest('noto_bodies', {
      method: 'POST',
      headers: { prefer: 'return=representation' },
      body: JSON.stringify([{ ...body, rev: operation.baseRev + 1 }]),
    });
    if (created.ok) return 'accepted';
    // Another device created it in the meantime: that is a real conflict.
    return this.currentRev(operation.entityId);
  }

  private async pushDocument(operation: RemoteOperation): Promise<void> {
    const payload = (operation.payload ?? {}) as { title?: string; editorType?: string };
    const response = await this.rest('noto_documents?on_conflict=user_id,document_id', {
      method: 'POST',
      headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify([
        {
          user_id: this.session.userId,
          document_id: operation.entityId,
          title: payload.title ?? '',
          editor_type: payload.editorType ?? 'plain',
          updated_at: nowIso(),
        },
      ]),
    });
    if (!response.ok) throw new Error(`document write failed (${response.status})`);
  }

  private async log(operation: RemoteOperation): Promise<void> {
    const response = await this.rest('noto_operations', {
      method: 'POST',
      headers: { prefer: 'return=minimal' },
      body: JSON.stringify([
        {
          user_id: this.session.userId,
          device_id: this.deviceId,
          client_op_id: operation.id,
          entity: operation.entity,
          entity_id: operation.entityId,
          op: operation.op,
          base_rev: operation.baseRev,
          payload: operation.payload,
        },
      ]),
    });
    // 409 means this operation was already logged, which is exactly what a retry
    // after a dropped response looks like. Nothing to do.
    if (!response.ok && response.status !== 409) throw new Error(`operation log failed (${response.status})`);
  }

  async push(operations: RemoteOperation[]): Promise<PushResult> {
    const accepted: string[] = [];
    const conflicts: PushResult['conflicts'] = [];
    const errors: PushResult['errors'] = [];

    for (const operation of operations) {
      try {
        if (operation.entity === 'document_body') {
          const outcome = await this.pushBody(operation);
          if (outcome !== 'accepted') {
            conflicts.push({ id: operation.id, entityId: operation.entityId, serverRev: outcome });
            continue;
          }
        } else if (operation.entity === 'document') {
          await this.pushDocument(operation);
        }
        await this.log(operation);
        accepted.push(operation.id);
      } catch (error) {
        errors.push({ id: operation.id, message: error instanceof Error ? error.message : String(error) });
      }
    }

    return { accepted, conflicts, errors };
  }

  async pull(cursor: string | null): Promise<PullResult> {
    const since = cursor ?? '0';
    const response = await this.rest(
      `noto_operations?select=client_op_id,device_id,entity,entity_id,op,base_rev,payload,created_at,server_rev&server_rev=gt.${since}&order=server_rev.asc&limit=200`,
    );
    if (!response.ok) throw new Error(`pull failed (${response.status})`);
    const rows = (await response.json()) as OperationRow[];

    // Device ids are uuids; a person needs a name. One small read, and only when
    // something actually came back.
    const names = new Map<string, string>();
    if (rows.length > 0) {
      const devices = await this.rest('noto_devices?select=id,name');
      if (devices.ok) {
        for (const device of (await devices.json()) as { id: string; name: string }[]) {
          names.set(device.id, device.name);
        }
      }
    }
    const operations: RemoteOperation[] = rows.map((row) => ({
      id: row.client_op_id,
      deviceId: row.device_id,
      entity: row.entity,
      entityId: row.entity_id,
      op: row.op,
      baseRev: row.base_rev,
      payload: row.payload,
      createdAt: Date.parse(row.created_at),
      serverRev: row.server_rev,
      deviceName: names.get(row.device_id),
    }));
    const last = rows.length > 0 ? String(rows[rows.length - 1].server_rev) : cursor;
    return { operations, cursor: last };
  }
}

export interface AttachmentUpload {
  attachmentId: string;
  documentId: string;
  filename: string;
  mimeType: string;
  bytes: Uint8Array;
  sha256: string;
}

/**
 * Attachment bytes go to the private bucket, one folder per user, which is what the
 * storage policy checks. The row in noto_attachments records where they went; the
 * file itself is never read back through the database.
 */
export async function uploadAttachment(
  config: SupabaseConfig,
  session: SupabaseSession,
  upload: AttachmentUpload,
  fetchImpl: FetchLike = fetch,
): Promise<{ path: string; status: number }> {
  const safeName = upload.filename.replace(/[^A-Za-z0-9._ -]+/g, '_').slice(0, 120);
  const path = `${session.userId}/${upload.attachmentId}-${safeName}`;
  const put = await fetchImpl(`${config.url}/storage/v1/object/noto-attachments/${path}`, {
    method: 'POST',
    headers: {
      apikey: config.anonKey,
      authorization: `Bearer ${session.accessToken}`,
      'content-type': upload.mimeType || 'application/octet-stream',
      'x-upsert': 'true',
    },
    body: upload.bytes as unknown as BodyInit,
  });
  if (!put.ok) throw new Error(`attachment upload failed (${put.status})`);
  const row = await fetchImpl(`${config.url}/rest/v1/noto_attachments`, {
    method: 'POST',
    headers: {
      apikey: config.anonKey,
      authorization: `Bearer ${session.accessToken}`,
      'content-type': 'application/json',
      prefer: 'resolution=merge-duplicates,return=minimal',
    },
    body: JSON.stringify([
      {
        user_id: session.userId,
        attachment_id: upload.attachmentId,
        document_id: upload.documentId,
        filename: upload.filename,
        mime_type: upload.mimeType || 'application/octet-stream',
        byte_size: upload.bytes.byteLength,
        sha256: upload.sha256,
        storage_path: path,
      },
    ]),
  });
  if (!row.ok && row.status !== 409) throw new Error(`attachment record failed (${row.status})`);
  return { path, status: put.status };
}

/** Read the bytes back, for the download proof. */
export async function downloadAttachment(
  config: SupabaseConfig,
  session: SupabaseSession,
  path: string,
  fetchImpl: FetchLike = fetch,
): Promise<Uint8Array> {
  const response = await fetchImpl(`${config.url}/storage/v1/object/noto-attachments/${path}`, {
    headers: { apikey: config.anonKey, authorization: `Bearer ${session.accessToken}` },
  });
  if (!response.ok) throw new Error(`attachment download failed (${response.status})`);
  return new Uint8Array(await response.arrayBuffer());
}

/** Map an outbox row to the transport's shape (payload arrives as JSON text). */
export const toOperation = (operation: SyncOperation): RemoteOperation => ({
  id: operation.id,
  deviceId: operation.deviceId,
  entity: operation.entity,
  entityId: operation.entityId,
  op: operation.op,
  baseRev: operation.baseRev,
  payload: operation.payloadJson ? (JSON.parse(operation.payloadJson) as unknown) : null,
  createdAt: operation.createdAt,
});
