const { randomBytes } = require('node:crypto');
const { copyFileSync, constants, existsSync, mkdirSync } = require('node:fs');
const { join } = require('node:path');
const { app, BrowserWindow, dialog, ipcMain, session, utilityProcess } = require('electron');
const { autoUpdater } = require('electron-updater');

const host = '127.0.0.1';
// A stable origin keeps the desktop browser's local storage across launches.
const port = 32182;
const origin = `http://${host}:${port}`;
let backend;
let window;
let quitting = false;
let updateTimer;
let updateState = { status: 'idle', version: app.getVersion() };

function publishUpdate(status, detail = '') {
  updateState = { status, detail, version: app.getVersion() };
  if (window && !window.isDestroyed()) window.webContents.send('workbench:update-status', updateState);
}

function watchForUpdates() {
  if (!app.isPackaged) return;
  autoUpdater.on('checking-for-update', () => publishUpdate('checking'));
  autoUpdater.on('update-available', (info) => publishUpdate('downloading', info.version));
  autoUpdater.on('update-not-available', () => publishUpdate('current'));
  autoUpdater.on('error', (error) => {
    console.warn('Workbench update check failed:', error.message);
    publishUpdate('error', error.message);
  });
  autoUpdater.on('update-downloaded', () => {
    publishUpdate('ready');
    if (window && !window.isDestroyed()) window.setTitle('Workbench IDE — update ready on exit');
  });
  const check = () => autoUpdater.checkForUpdates().catch((error) => publishUpdate('error', error.message));
  void check();
  updateTimer = setInterval(check, 30 * 60 * 1000);
  updateTimer.unref();
}

function startBackend(token) {
  const appPath = app.getAppPath();
  const dataPath = app.getPath('userData');
  mkdirSync(dataPath, { recursive: true });
  const settings = join(dataPath, '.env.local');
  if (app.isPackaged && !existsSync(settings)) {
    copyFileSync(join(appPath, '.env.local.example'), settings, constants.COPYFILE_EXCL);
  }

  return new Promise((resolve, reject) => {
    backend = utilityProcess.fork(join(__dirname, 'server.cjs'), [], {
      cwd: dataPath,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        WORKBENCH_DESKTOP: '1',
        WORKBENCH_APP_PATH: appPath,
        WORKBENCH_DATA_DIR: join(dataPath, '.workbench'),
        WORKBENCH_SETTINGS: app.isPackaged ? settings : join(appPath, '.env.local'),
        WORKBENCH_PORT: String(port),
        WORKBENCH_TOKEN: token,
      },
    });
    const timeout = setTimeout(() => reject(new Error('The local server did not start within 45 seconds.')), 45000);
    let ready = false;
    backend.once('message', (message) => {
      clearTimeout(timeout);
      if (message.error) {
        reject(new Error(message.error));
        return;
      }
      ready = true;
      resolve();
    });
    backend.once('exit', (code) => {
      clearTimeout(timeout);
      backend = undefined;
      if (!ready) reject(new Error(`The local server exited during startup (code ${code}).`));
      else if (!quitting) {
        dialog.showErrorBox('Workbench server stopped', `The local server exited (code ${code}). Reopen Workbench to restart it.`);
        app.quit();
      }
    });
  });
}

async function openWorkbench() {
  const token = randomBytes(32).toString('hex');
  await startBackend(token);
  const desktopSession = session.fromPartition('persist:workbench');
  desktopSession.webRequest.onBeforeSendHeaders({ urls: [`${origin}/*`] }, (details, done) => {
    const startsInApp = details.initiatorOrigin === origin;
    const opensApp = details.initiatorOrigin === undefined && details.resourceType === 'mainFrame';
    if (startsInApp || opensApp) {
      details.requestHeaders['X-Workbench-Desktop'] = token;
    }
    done({ requestHeaders: details.requestHeaders });
  });

  window = new BrowserWindow({
    title: 'Workbench IDE',
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#1e1e1e',
    autoHideMenuBar: true,
    show: false,
    webPreferences: { session: desktopSession, preload: join(__dirname, 'preload.cjs'), nodeIntegration: false, contextIsolation: true, sandbox: true },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  const keepWorkbenchOpen = (event) => {
    if (event.isMainFrame && new URL(event.url).origin !== origin) event.preventDefault();
  };
  window.webContents.on('will-navigate', keepWorkbenchOpen);
  window.webContents.on('will-redirect', keepWorkbenchOpen);
  window.once('ready-to-show', () => window.show());
  await window.loadURL(origin);
  watchForUpdates();
}

ipcMain.handle('workbench:update-state', () => updateState);
ipcMain.handle('workbench:check-update', async () => {
  if (!app.isPackaged) return publishUpdate('development');
  if (updateState.status === 'ready') return updateState;
  try {
    await autoUpdater.checkForUpdates();
  } catch (error) {
    publishUpdate('error', error.message);
  }
  return updateState;
});
ipcMain.handle('workbench:install-update', () => {
  if (updateState.status === 'ready') autoUpdater.quitAndInstall();
});

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.whenReady().then(openWorkbench).catch((error) => {
    dialog.showErrorBox('Workbench could not start', error.message);
    app.quit();
  });
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', () => {
    quitting = true;
    clearInterval(updateTimer);
    backend?.kill();
  });
}
