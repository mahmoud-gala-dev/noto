import { createRoot } from 'react-dom/client';
import '@noto/ui/styles.css';
import './fonts.css';
import { App } from './App';
import { createStore } from './store';
import './pwa';

const root = document.getElementById('root');
if (!root) throw new Error('missing #root');

const { store, platform, windowControls } = createStore();

store
  .init()
  .then(() => {
    createRoot(root).render(<App store={store} platform={platform} windowControls={windowControls} />);
  })
  .catch((error: unknown) => {
    root.textContent = `NOTO failed to start: ${String(error)}`;
  });

// The installed app opens with no network: the worker precaches the shell.
if (import.meta.env.PROD && 'serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register(new URL('sw.js', document.baseURI).href).catch(() => undefined);
  });
}
