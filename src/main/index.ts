import path from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, nativeTheme, shell } from 'electron';
import icon from '../../resources/icon.png?asset';
import { openDatabase } from '../core/db';
import { copyLegacyData } from '../core/legacy';
import { defaultDataDir, defaultDbPath, legacyDataDir, unpackagedDataDir } from '../core/paths';
import { Store } from '../core/store';
import { API_METHODS, type Api } from '../shared/api';
import { createApi } from './api';
import { initCrashReporting, writeCrash } from './crash';

process.removeAllListeners('warning'); // node:sqlite ExperimentalWarning

const isMac = process.platform === 'darwin';
const dbPath = defaultDbPath();
let win: BrowserWindow | null = null;

// Window chrome colors follow the app tokens (--bg and --text-2 in styles/tokens.css).
const CHROME = {
  light: { bg: '#f9f9f9', symbols: '#585458' },
  dark: { bg: '#1b191b', symbols: '#c9c5c9' },
};
const chrome = () => (nativeTheme.shouldUseDarkColors ? CHROME.dark : CHROME.light);

function createWindow(): BrowserWindow {
  const c = chrome();
  const w = new BrowserWindow({
    width: 1240,
    height: 860,
    minWidth: 780,
    minHeight: 540,
    show: false,
    title: 'Projectory',
    icon, // Windows and Linux; the installed app also gets it from build/icon.png
    backgroundColor: c.bg,
    titleBarStyle: 'hidden',
    ...(isMac
      ? { trafficLightPosition: { x: 16, y: 16 } }
      : { titleBarOverlay: { color: c.bg, symbolColor: c.symbols, height: 47 } }),
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });

  w.once('ready-to-show', () => w.show());

  // Links never open inside the app.
  w.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  w.webContents.on('will-navigate', (e, url) => {
    if (url !== w.webContents.getURL()) e.preventDefault();
  });

  if (process.env.ELECTRON_RENDERER_URL) void w.loadURL(process.env.ELECTRON_RENDERER_URL);
  else void w.loadFile(path.join(__dirname, '../renderer/index.html'));
  return w;
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  initCrashReporting(defaultDataDir());

  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  void app.whenReady().then(() => {
    let store: Store;
    try {
      // The Store version takes over the data of a regular install (a no-op in the regular install itself).
      copyLegacyData(unpackagedDataDir(), defaultDataDir());
      copyLegacyData(legacyDataDir(), defaultDataDir());
      store = new Store(openDatabase(dbPath));
    } catch (err) {
      // Never continue with an empty database: it would look as if all projects were gone.
      writeCrash('database', err);
      dialog.showErrorBox(
        'Projectory could not open its data',
        `${(err as Error).message}\n\nNothing was deleted. Close other copies of the app and try again.\n\n${defaultDataDir()}`,
      );
      app.exit(1);
      return;
    }
    nativeTheme.themeSource = store.getSettings().theme;

    const api = createApi({ store, dbPath, getWindow: () => win, version: app.getVersion() });
    ipcMain.handle('api', async (_e, method: string, ...args: unknown[]) => {
      if (!(API_METHODS as readonly string[]).includes(method)) throw new Error(`Unknown method ${method}`);
      const fn = api[method as keyof Api] as (...a: unknown[]) => Promise<unknown>;
      return fn(...args);
    });

    nativeTheme.on('updated', () => {
      if (!win || isMac) return;
      const c = chrome();
      win.setBackgroundColor(c.bg);
      win.setTitleBarOverlay({ color: c.bg, symbolColor: c.symbols, height: 47 });
    });

    if (isMac && !app.isPackaged) app.dock?.setIcon(icon); // the packaged app has it in its bundle
    win = createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) win = createWindow();
    });

    app.on('before-quit', () => store.close());
  });

  app.on('window-all-closed', () => {
    if (!isMac) app.quit();
  });
}
