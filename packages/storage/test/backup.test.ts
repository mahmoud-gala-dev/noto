import { describe, expect, it } from 'vitest';
import { BACKUP_INTERVAL_MS, backupDue, backupFileName } from '../../../apps/web/src/backup.js';

describe('the weekly backup', () => {
  it('is owed when there was never a copy', () => {
    expect(backupDue(null, Date.now())).toBe(true);
  });

  it('is owed after a week and not before it', () => {
    const now = 1_800_000_000_000;
    expect(backupDue(now - BACKUP_INTERVAL_MS + 60_000, now)).toBe(false);
    expect(backupDue(now - BACKUP_INTERVAL_MS, now)).toBe(true);
  });

  it('names the copy by its day, so a week never collides', () => {
    expect(backupFileName(new Date('2026-12-17T09:00:00Z'))).toBe('noto-backup-2026-12-17.zip');
  });
});
