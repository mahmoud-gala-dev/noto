import type { Translator } from '@noto/i18n';

export interface RecoveryBannerProps {
  t: Translator;
  count: number;
  onRestore: () => void;
  onDiscard: () => void;
}

/** Shown on boot when the journal holds text that never reached a save. */
export function RecoveryBanner({ t, count, onRestore, onDiscard }: RecoveryBannerProps) {
  return (
    <div className="noto-recovery" role="alert" data-recovery-count={count}>
      <div className="noto-recovery-text">
        <strong>{t('recovery.title')}</strong>
        <span>{t('recovery.body')}</span>
      </div>
      <div className="noto-recovery-actions">
        <button type="button" className="noto-ghost noto-recovery-discard" onClick={onDiscard}>
          {t('recovery.discard')}
        </button>
        <button type="button" className="noto-primary noto-recovery-restore" onClick={onRestore}>
          {t('recovery.restore')}
        </button>
      </div>
    </div>
  );
}
