import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { app, BrowserWindow, ipcMain, session, shell } from 'electron';
import { SqliteStore } from '@noto/storage/sqlite';
import { STORE_METHODS, storeSchemas, type StoreMethod } from './contract.js';

const DEV_URL = process.env.NOTO_DEV_URL;
const SHOT_PATH = process.env.NOTO_SHOT;
const EPHEMERAL = process.env.NOTO_EPHEMERAL === '1';

let store: SqliteStore | null = null;
let mainWindow: BrowserWindow | null = null;

const isTrustedSender = (url: string): boolean => {
  if (url.startsWith('file://')) return true;
  if (DEV_URL && url.startsWith(DEV_URL)) return true;
  return false;
};

async function openStore(): Promise<SqliteStore> {
  if (store) return store;
  let path = ':memory:';
  if (!EPHEMERAL) {
    const dir = app.getPath('userData');
    await mkdir(dir, { recursive: true });
    path = join(dir, 'noto.db');
  }
  const created = new SqliteStore(path);
  await created.init();
  store = created;
  return created;
}

function registerIpc(): void {
  ipcMain.handle('noto:invoke', async (event, method: unknown, args: unknown) => {
    const frameUrl = event.senderFrame?.url ?? '';
    if (!isTrustedSender(frameUrl)) throw new Error(`blocked IPC sender: ${frameUrl}`);
    if (typeof method !== 'string' || !STORE_METHODS.includes(method as StoreMethod)) {
      throw new Error(`unknown store method: ${String(method)}`);
    }
    const parsed = storeSchemas[method as StoreMethod].parse(args ?? []);
    const target = await openStore();
    const fn = (target as unknown as Record<string, (...a: unknown[]) => unknown>)[method];
    if (typeof fn !== 'function') throw new Error(`not a method: ${method}`);
    return await fn.apply(target, parsed as unknown[]);
  });

  ipcMain.on('noto:window', (event, action: unknown) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    if (!window) return;
    if (action === 'minimize') window.minimize();
    else if (action === 'maximize') {
      if (window.isMaximized()) window.unmaximize();
      else window.maximize();
    } else if (action === 'close') window.close();
  });
}

function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1100,
    height: 720,
    minWidth: 720,
    minHeight: 480,
    show: false,
    frame: false,
    backgroundColor: '#1b1b1b',
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      nodeIntegrationInSubFrames: false,
      sandbox: true,
      webSecurity: true,
      webviewTag: false,
      allowRunningInsecureContent: false,
      experimentalFeatures: false,
    },
  });

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) void shell.openExternal(url);
    return { action: 'deny' };
  });

  window.webContents.on('will-navigate', (event, url) => {
    if (!isTrustedSender(url)) event.preventDefault();
  });

  window.once('ready-to-show', () => window.show());

  // Packaged, the web build lives beside the app in resources/web.
  const target =
    DEV_URL ??
    (app.isPackaged
      ? join(process.resourcesPath, 'web', 'index.html')
      : join(__dirname, '../../web/dist-desktop/index.html'));
  if (DEV_URL) void window.loadURL(DEV_URL);
  else void window.loadFile(target);

  if (SHOT_PATH) {
    window.webContents.once('did-finish-load', () => {
      setTimeout(() => {
        void (async () => {
          try {
            const image = await window.webContents.capturePage();
            await writeFile(SHOT_PATH, image.toPNG());
            console.log(`screenshot written: ${SHOT_PATH}`);
          } catch (error) {
            console.error('screenshot failed', error);
          } finally {
            app.quit();
          }
        })();
      }, 2500);
    });
  }

  return window;
}

/**
 * The renderer needs no device permission at all: no camera, no microphone, no
 * notifications, no clipboard read. Everything is refused, which is also what
 * stops a pasted page from asking on the user's behalf.
 */
function lockDownSession(): void {
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
}

/** Any window the app did not create is closed, and no contents may navigate away. */
function lockDownContents(): void {
  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith('https://') || url.startsWith('http://')) void shell.openExternal(url);
      return { action: 'deny' };
    });
    contents.on('will-attach-webview', (event) => event.preventDefault());
    contents.on('will-navigate', (event, url) => {
      if (!isTrustedSender(url)) event.preventDefault();
    });
  });
}

app.whenReady().then(async () => {
  lockDownSession();
  lockDownContents();
  registerIpc();
  await openStore();
  mainWindow = createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) mainWindow = createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  void store?.close();
});
