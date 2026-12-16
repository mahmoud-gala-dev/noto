import { contextBridge, ipcRenderer } from 'electron';

/**
 * The only surface the renderer gets. No node, no filesystem, no generic
 * channel access: one allowlisted invoke plus three window commands.
 */
contextBridge.exposeInMainWorld('noto', {
  platform: 'desktop',
  invoke: (method: string, args: unknown[]) => ipcRenderer.invoke('noto:invoke', method, args),
  minimize: () => ipcRenderer.send('noto:window', 'minimize'),
  maximize: () => ipcRenderer.send('noto:window', 'maximize'),
  close: () => ipcRenderer.send('noto:window', 'close'),
});
