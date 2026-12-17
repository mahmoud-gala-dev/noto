import type { Translator } from '@noto/i18n';
import { formatBytes, MAX_TOTAL_ATTACHMENT_BYTES } from '@noto/core';
import type { Attachment } from '@noto/shared-types';

export interface AttachmentsPanelProps {
  t: Translator;
  attachments: Attachment[];
  onInsertImage: (attachment: Attachment) => void;
  onOpen: (attachment: Attachment) => void;
  onDelete: (attachment: Attachment) => void;
  onAddFiles: () => void;
  onClose: () => void;
  /** Where each file's text stands: being read, ready, or nothing to read. */
  textStates?: Record<string, 'pending' | 'ready' | 'empty' | 'failed'>;
}

/** The files a document carries. Adding happens in the editor; this lists them. */
export function AttachmentsPanel({
  t,
  attachments,
  onInsertImage,
  onOpen,
  onDelete,
  onAddFiles,
  onClose,
  textStates,
}: AttachmentsPanelProps) {
  return (
    <aside className="noto-appearance noto-attachments" role="dialog" aria-label={t('attachments.title')}>
      <header className="noto-appearance-head">
        <h2>{t('attachments.title')}</h2>
        <button type="button" className="noto-appearance-close" onClick={onClose} aria-label={t('appearance.done')}>
          &#215;
        </button>
      </header>
      <div className="noto-appearance-body">
        <p className="noto-attachments-usage" data-attachment-usage={attachments.reduce((sum, item) => sum + item.byteSize, 0)}>
          {t('attachments.usage', {
            used: formatBytes(attachments.reduce((sum, item) => sum + item.byteSize, 0)),
            total: formatBytes(MAX_TOTAL_ATTACHMENT_BYTES),
          })}
        </p>
        {attachments.length === 0 ? (
          <p className="noto-attachments-empty">{t('attachments.empty')}</p>
        ) : (
          <ul className="noto-attachment-list">
            {attachments.map((attachment) => (
              <li key={attachment.id} className="noto-attachment-row" data-attachment-id={attachment.id}>
                <span className="noto-attachment-name" title={attachment.filename}>
                  {attachment.filename}
                </span>
                <span className="noto-attachment-size">{formatBytes(attachment.byteSize)}</span>
                {textStates?.[attachment.id] && (
                  <span className="noto-attachment-text-state" data-state={textStates[attachment.id]}>
                    {t(`fileText.${textStates[attachment.id]}`)}
                  </span>
                )}
                <button
                  type="button"
                  className="noto-attachment-action"
                  onClick={() => onOpen(attachment)}
                  title={t('attachments.open')}
                >
                  {t('attachments.open')}
                </button>
                {attachment.mimeType.startsWith('image/') && (
                  <button
                    type="button"
                    className="noto-attachment-action"
                    onClick={() => onInsertImage(attachment)}
                    title={t('attachments.insert')}
                  >
                    {t('attachments.insert')}
                  </button>
                )}
                <button
                  type="button"
                  className="noto-attachment-action is-danger"
                  onClick={() => onDelete(attachment)}
                  title={t('attachments.delete')}
                >
                  &#215;
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <footer className="noto-appearance-foot">
        <button type="button" className="noto-ghost" onClick={onAddFiles}>
          {t('attachments.add')}
        </button>
        <button type="button" className="noto-primary" onClick={onClose}>
          {t('appearance.done')}
        </button>
      </footer>
    </aside>
  );
}
