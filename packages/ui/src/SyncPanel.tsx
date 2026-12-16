import { useState } from 'react';
import type { Translator } from '@noto/i18n';

export type ConflictChoiceView = 'mine' | 'theirs' | 'both';

export interface SyncConflictView {
  id: string;
  title: string;
  localBody: string;
  remoteBody: string;
  deviceId: string;
}

export interface SyncAttachmentView {
  id: string;
  filename: string;
  size: string;
}

export interface SyncPanelProps {
  t: Translator;
  configured: boolean;
  url: string | null;
  pending: number;
  conflicts: SyncConflictView[];
  notice: string | null;
  attachments: SyncAttachmentView[];
  uploadedCount: number;
  uploadStatus: string | null;
  onSimulateUpload: () => void;
  onUploadFiles: () => void;
  sessionEmail: string | null;
  authNotice: string | null;
  authBusy: boolean;
  onSignIn: (email: string, password: string) => void;
  onSignUp: (email: string, password: string) => void;
  onSignOut: () => void;
  onPushNow: () => void;
  onPullNow: () => void;
  pushNotice: string | null;
  onConnect: (url: string, key: string) => void;
  onDisconnect: () => void;
  onSimulate: () => void;
  onResolve: (id: string, choice: ConflictChoiceView) => void;
  onClose: () => void;
}

const clip = (line: string): string => (line.length > 60 ? `${line.slice(0, 60)}…` : line);

/**
 * A conflict is usually an edit at the end of a long document, so a preview that
 * shows only the first line would show the same thing twice. This shows both
 * ends, which is where the two texts actually differ.
 */
const preview = (body: string): string => {
  const lines = body
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length === 0) return '';
  const first = clip(lines[0]);
  const last = clip(lines[lines.length - 1]);
  return lines.length === 1 || first === last ? first : `${first} … ${last}`;
};

/**
 * The sync side panel: where the project address is entered, what is waiting to
 * go up, and the conflicts that need a person.
 *
 * A conflict never resolves itself. Each one shows the two texts and the three
 * choices, and the document is only rewritten after one of them is picked.
 */
export function SyncPanel(props: SyncPanelProps) {
  const { t, configured, url, pending, conflicts, notice } = props;
  const [draftUrl, setDraftUrl] = useState(url ?? '');
  const [draftKey, setDraftKey] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  return (
    <aside className="noto-sync" role="dialog" aria-modal="false" aria-label={t('sync.title')}>
      <div className="noto-sync-head">
        <strong>{t('sync.title')}</strong>
        <button type="button" className="noto-icon-button" aria-label={t('action.close')} onClick={props.onClose}>
          ×
        </button>
      </div>

      <p className="noto-sync-status" data-sync-state={configured ? 'configured' : 'local'}>
        {configured ? t('sync.statusConfigured', { url: url ?? '' }) : t('sync.statusLocal')}
      </p>
      <p className="noto-sync-pending" data-sync-pending={pending}>
        {t('sync.pending', { count: String(pending) })}
      </p>

      {configured ? (
        <button type="button" className="noto-sync-secondary" onClick={props.onDisconnect}>
          {t('sync.disconnect')}
        </button>
      ) : (
        <form
          className="noto-sync-form"
          onSubmit={(event) => {
            event.preventDefault();
            props.onConnect(draftUrl, draftKey);
          }}
        >
          <label className="noto-sync-field">
            <span>{t('sync.url')}</span>
            <input
              type="url"
              value={draftUrl}
              placeholder="https://project.supabase.co"
              onChange={(event) => setDraftUrl(event.target.value)}
            />
          </label>
          <label className="noto-sync-field">
            <span>{t('sync.key')}</span>
            <input
              type="password"
              value={draftKey}
              autoComplete="off"
              onChange={(event) => setDraftKey(event.target.value)}
            />
          </label>
          <button type="submit" className="noto-sync-primary">
            {t('sync.connect')}
          </button>
        </form>
      )}

      {notice ? (
        <p className="noto-sync-notice" role="status" data-sync-notice={notice}>
          {notice}
        </p>
      ) : null}

      {configured ? (
        <div className="noto-sync-auth">
          {props.sessionEmail ? (
            <>
              <p className="noto-sync-status" data-sync-account={props.sessionEmail}>
                {t('sync.signedInAs', { email: props.sessionEmail })}
              </p>
              <div className="noto-sync-choices">
                <button type="button" className="noto-sync-primary" data-sync-push="true" disabled={props.authBusy} onClick={props.onPushNow}>
                  {t('sync.pushNow')}
                </button>
                <button type="button" className="noto-sync-secondary" data-sync-pull="true" disabled={props.authBusy} onClick={props.onPullNow}>
                  {t('sync.pullNow')}
                </button>
                <button type="button" className="noto-sync-secondary" disabled={props.authBusy} onClick={props.onSignOut}>
                  {t('sync.signOut')}
                </button>
              </div>
            </>
          ) : (
            <form
              className="noto-sync-form"
              onSubmit={(event) => {
                event.preventDefault();
                props.onSignIn(email, password);
              }}
            >
              <label className="noto-sync-field">
                <span>{t('sync.email')}</span>
                <input type="email" value={email} autoComplete="username" onChange={(event) => setEmail(event.target.value)} />
              </label>
              <label className="noto-sync-field">
                <span>{t('sync.password')}</span>
                <input
                  type="password"
                  value={password}
                  autoComplete="current-password"
                  onChange={(event) => setPassword(event.target.value)}
                />
              </label>
              <div className="noto-sync-choices">
                <button type="submit" className="noto-sync-primary" disabled={props.authBusy} data-sync-signin="true">
                  {t('sync.signIn')}
                </button>
                <button
                  type="button"
                  className="noto-sync-secondary"
                  disabled={props.authBusy}
                  data-sync-signup="true"
                  onClick={() => props.onSignUp(email, password)}
                >
                  {t('sync.signUp')}
                </button>
              </div>
            </form>
          )}
          {props.authNotice ? (
            <p className="noto-sync-notice" role="status" data-sync-auth-notice={props.authNotice}>
              {props.authNotice}
            </p>
          ) : null}
          {props.pushNotice ? (
            <p className="noto-sync-notice" role="status" data-sync-push-notice={props.pushNotice}>
              {props.pushNotice}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="noto-sync-conflicts">
        <strong>{t('sync.conflicts')}</strong>
        {conflicts.length === 0 ? (
          <p className="noto-sync-empty">{t('sync.noConflicts')}</p>
        ) : (
          conflicts.map((conflict) => (
            <div key={conflict.id} className="noto-sync-conflict" data-conflict-id={conflict.id}>
              <p className="noto-sync-conflict-title">{conflict.title || t('doc.untitled')}</p>
              <p className="noto-sync-conflict-body">{t('sync.mine')}: {preview(conflict.localBody)}</p>
              <p className="noto-sync-conflict-body">{t('sync.theirs', { device: conflict.deviceId })}: {preview(conflict.remoteBody)}</p>
              <div className="noto-sync-choices">
                <button type="button" className="noto-sync-primary" onClick={() => props.onResolve(conflict.id, 'mine')}>
                  {t('sync.keepMine')}
                </button>
                <button type="button" className="noto-sync-secondary" onClick={() => props.onResolve(conflict.id, 'theirs')}>
                  {t('sync.keepTheirs')}
                </button>
                <button type="button" className="noto-sync-secondary" onClick={() => props.onResolve(conflict.id, 'both')}>
                  {t('sync.keepBoth')}
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {!configured ? (
        <button type="button" className="noto-sync-secondary" data-sync-simulate="true" onClick={props.onSimulate}>
          {t('sync.simulate')}
        </button>
      ) : null}

      <div className="noto-sync-uploads">
        <strong>{t('sync.uploads')}</strong>
        {props.attachments.length === 0 ? (
          <p className="noto-sync-empty">{t('sync.noUploads')}</p>
        ) : (
          <>
            <p className="noto-sync-pending" data-sync-uploaded={props.uploadedCount}>
              {t('sync.uploadedOf', { done: String(props.uploadedCount), total: String(props.attachments.length) })}
            </p>
            <ul className="noto-sync-upload-list">
              {props.attachments.map((attachment) => (
                <li key={attachment.id} className="noto-sync-upload-row" data-upload-id={attachment.id}>
                  <span className="noto-sync-upload-name">{attachment.filename}</span>
                  <span className="noto-sync-upload-size">{attachment.size}</span>
                </li>
              ))}
            </ul>
            {!configured ? (
              <button type="button" className="noto-sync-secondary" data-sync-simulate-upload="true" onClick={props.onSimulateUpload}>
                {t('sync.simulateUpload')}
              </button>
            ) : props.sessionEmail ? (
              <button type="button" className="noto-sync-primary" data-sync-upload="true" disabled={props.authBusy} onClick={props.onUploadFiles}>
                {t('sync.uploadFiles')}
              </button>
            ) : null}
          </>
        )}
        {props.uploadStatus ? (
          <p className="noto-sync-notice" role="status" data-sync-upload-status={props.uploadStatus}>
            {props.uploadStatus}
          </p>
        ) : null}
      </div>
    </aside>
  );
}
