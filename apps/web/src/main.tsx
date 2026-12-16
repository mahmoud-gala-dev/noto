import { createRoot } from 'react-dom/client';
import '@noto/ui/styles.css';
import './fonts.css';
import { App } from './App';
import { createStore } from './store';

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
