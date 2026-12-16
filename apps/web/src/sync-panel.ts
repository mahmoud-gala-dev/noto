import type { ConflictChoice, MergeConflict } from '@noto/sync';
import type { Translator } from '@noto/i18n';

/**
 * The sync panel's own state, kept out of App so the wiring stays readable.
 *
 * `connect` validates the address and key before anything is stored: a key that
 * claims the service_role role is refused with a plain message, and the config
 * is only written to local storage once it passes. `simulate` builds the change a
 * second device would have pushed, runs it through the real merge, and hands back
 * whatever needs a person's decision.
 */
export interface SyncSettings {
  url: string;
  anonKey: string;
}

export const SYNC_STORAGE_KEY = 'noto.sync.config';
export const SYNC_SESSION_KEY = 'noto.sync.session';

export function loadSyncSettings(): SyncSettings | null {
  try {
    const raw = window.localStorage.getItem(SYNC_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SyncSettings>;
    if (typeof parsed.url !== 'string' || typeof parsed.anonKey !== 'string') return null;
    return { url: parsed.url, anonKey: parsed.anonKey };
  } catch {
    return null;
  }
}

export function saveSyncSettings(settings: SyncSettings | null): void {
  try {
    if (!settings) window.localStorage.removeItem(SYNC_STORAGE_KEY);
    else window.localStorage.setItem(SYNC_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // A browser with storage disabled keeps the config for this session only.
  }
}

/** The session survives a reload so a signed-in device stays signed in. */
export function saveSyncSession(session: { accessToken: string; refreshToken: string; userId: string; email: string; expiresAt: number } | null): void {
  try {
    if (!session) window.localStorage.removeItem(SYNC_SESSION_KEY);
    else window.localStorage.setItem(SYNC_SESSION_KEY, JSON.stringify(session));
  } catch {
    // Storage disabled: the session lasts for this page only.
  }
}

export function loadSyncSession(): { accessToken: string; refreshToken: string; userId: string; email: string; expiresAt: number } | null {
  try {
    const raw = window.localStorage.getItem(SYNC_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (typeof parsed.accessToken !== 'string' || typeof parsed.refreshToken !== 'string') return null;
    if (typeof parsed.expiresAt === 'number' && parsed.expiresAt < Date.now()) return null;
    return {
      accessToken: parsed.accessToken,
      refreshToken: parsed.refreshToken,
      userId: String(parsed.userId ?? ''),
      email: String(parsed.email ?? ''),
      expiresAt: Number(parsed.expiresAt ?? 0),
    };
  } catch {
    return null;
  }
}

/** The message shown for a rejected config, in the user's language. */
export function connectErrorMessage(t: Translator, error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (/service_role/.test(message)) return t('sync.refusedServiceRole');
  if (/https/.test(message)) return t('sync.refusedHttps');
  return t('sync.refusedGeneric');
}

/** A conflict as the panel shows it. */
export function conflictForPanel(conflict: MergeConflict): {
  id: string;
  title: string;
  localBody: string;
  remoteBody: string;
  deviceId: string;
} {
  return {
    id: conflict.documentId,
    title: conflict.title,
    localBody: conflict.localBody,
    remoteBody: conflict.remoteBody,
    deviceId: conflict.deviceId,
  };
}

export type { ConflictChoice };
