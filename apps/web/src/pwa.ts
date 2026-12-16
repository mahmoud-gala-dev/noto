/**
 * Install and update plumbing for the web app.
 *
 * Install: the browser fires `beforeinstallprompt` once the manifest, the icons
 * and the service worker qualify; we keep it so the app can offer its own
 * button instead of hoping the person finds the browser's menu.
 *
 * Update: a deploy replaces sw.js, the new worker installs and takes control.
 * The page that is already open keeps running the old code, so we surface a
 * Reload prompt rather than swapping the bundle under someone mid-sentence.
 */

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<(available: boolean) => void>();

const notify = () => {
  for (const listener of listeners) listener(deferred !== null);
};

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferred = event as InstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    notify();
  });
}

export function installAvailable(): boolean {
  return deferred !== null;
}

export function onInstallAvailable(listener: (available: boolean) => void): () => void {
  listeners.add(listener);
  listener(installAvailable());
  return () => listeners.delete(listener);
}

export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!deferred) return 'unavailable';
  const prompt = deferred;
  await prompt.prompt();
  const choice = await prompt.userChoice;
  deferred = null;
  notify();
  return choice.outcome;
}

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches ?? false;
  const ios = (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  return standalone || ios;
}

/** Calls `onReady` when a newer worker has installed over an older one. */
export function watchForUpdates(onReady: () => void): void {
  if (!('serviceWorker' in navigator)) return;
  void navigator.serviceWorker.ready.then((registration) => {
    if (registration.waiting && navigator.serviceWorker.controller) onReady();
    registration.addEventListener('updatefound', () => {
      const installing = registration.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller) onReady();
      });
    });
    // A long-lived tab can miss the install event: ask for a check now and then.
    window.setInterval(() => void registration.update().catch(() => undefined), 15 * 60 * 1000);
  });
}
