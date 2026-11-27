// Desktop shell for the Wind & Tornado Load Designer (index.html).
const { app, BrowserWindow, Menu, shell, dialog, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { autoUpdater } = require('electron-updater');

const APP_NAME = 'TornaWind';
const WINDOW_TITLE = APP_NAME + ' — Wind & Tornado Load Designer (ASCE/SEI 7-22)';
let win = null;

// Only one copy of the program at a time; a second launch focuses the first window.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });
  app.whenReady().then(() => {
    createWindow();
    setupUpdater();
  });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    show: false,
    backgroundColor: '#0b2e59',
    title: WINDOW_TITLE,
    icon: path.join(__dirname, 'build', 'icon.ico'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      preload: path.join(__dirname, 'preload.js')
    }
  });

  win.loadFile(path.join(__dirname, 'index.html'));
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.on('closed', () => { win = null; });
  // Keep the product name in the title bar instead of the page's <title>.
  win.on('page-title-updated', (e) => e.preventDefault());

  // Links to websites open in the user's normal browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file:')) { e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); }
  });

  // Report downloads (PDF, Word, HTML, CSV) get a normal "Save As" dialog.
  win.webContents.session.on('will-download', (_e, item) => {
    item.setSaveDialogOptions({
      title: 'Save ' + item.getFilename(),
      defaultPath: path.join(app.getPath('documents'), item.getFilename())
    });
  });

  buildMenu();
}


// ---------------------------------------------------------------------------
// Report export. PDF is produced here with Chromium's native printer (fast,
// vector, searchable text) instead of rasterising the page in the window,
// which froze the app on long reports. Files are written from here too, so a
// failure (e.g. the file is open in Word/Acrobat) is reported instead of hanging.
// ---------------------------------------------------------------------------
const FILTERS = {
  pdf: [{ name: 'PDF document', extensions: ['pdf'] }],
  docx: [{ name: 'Word document', extensions: ['docx'] }],
  html: [{ name: 'HTML file', extensions: ['html'] }],
  csv: [{ name: 'CSV file', extensions: ['csv'] }]
};

function safeName(n) {
  return String(n || 'TornaWind_Report').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 120);
}

async function askSavePath(name, ext) {
  const e = String(ext || path.extname(name).slice(1) || 'pdf').toLowerCase();
  const r = await dialog.showSaveDialog(win, {
    title: 'Save ' + safeName(name),
    defaultPath: path.join(app.getPath('documents'), safeName(name)),
    filters: FILTERS[e] || []
  });
  return r.canceled || !r.filePath ? null : r.filePath;
}

function friendlyWriteError(err) {
  if (err && (err.code === 'EBUSY' || err.code === 'EPERM' || err.code === 'EACCES')) {
    return 'The file could not be written. If it is open in Word or a PDF viewer, close it and try again, or choose another name or folder.';
  }
  return String(err && err.message || err);
}

ipcMain.handle('tw:pick-save-path', (_e, { name, ext }) => askSavePath(name, ext));

ipcMain.handle('tw:save-file', async (_e, { name, data }) => {
  try {
    const file = await askSavePath(name);
    if (!file) return { canceled: true };
    await fs.promises.writeFile(file, typeof data === 'string' ? data : Buffer.from(data));
    return { path: file };
  } catch (err) { log('save-file error:', err && (err.stack || err)); return { error: friendlyWriteError(err) }; }
});

ipcMain.handle('tw:save-pdf', async (_e, { path: file, html, footer }) => {
  let hidden = null, tmp = null;
  try {
    if (!file) return { error: 'No file name chosen.' };
    tmp = path.join(app.getPath('temp'), 'tornawind-report-' + Date.now() + '.html');
    await fs.promises.writeFile(tmp, html, 'utf8');
    hidden = new BrowserWindow({
      show: false, width: 900, height: 1200,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false, spellcheck: false }
    });
    const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const work = (async () => {
      await hidden.loadFile(tmp);
      return hidden.webContents.printToPDF({
        pageSize: 'A4', printBackground: true, preferCSSPageSize: true, displayHeaderFooter: true,
        headerTemplate: '<span></span>',
        footerTemplate: '<div style="font-family:Arial,Helvetica,sans-serif;font-size:7.5px;color:#6e6e6e;width:100%;padding:0 14mm;display:flex;justify-content:space-between;box-sizing:border-box">' +
          '<span>' + esc(footer || '') + '</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>'
      });
    })();
    const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error('PDF creation timed out.')), 90000));
    const pdf = await Promise.race([work, timeout]);
    await fs.promises.writeFile(file, pdf);
    return { path: file };
  } catch (err) { log('save-pdf error:', err && (err.stack || err)); return { error: friendlyWriteError(err) }; }
  finally {
    try { if (hidden && !hidden.isDestroyed()) hidden.destroy(); } catch (e) { }
    try { if (tmp) fs.promises.unlink(tmp).catch(() => { }); } catch (e) { }
  }
});

function buildMenu() {
  const template = [
    {
      label: 'File',
      submenu: [
        { label: 'Print…', accelerator: 'CmdOrCtrl+P', click: () => win && win.webContents.print() },
        { type: 'separator' },
        { role: 'quit', label: 'Exit' }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' }, { role: 'redo' }, { type: 'separator' },
        { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }
      ]
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { type: 'separator' },
        { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' }])
      ]
    },
    {
      label: 'Help',
      submenu: [
        { label: 'Check for Updates…', click: () => checkForUpdates(true) },
        { type: 'separator' },
        {
          label: 'About ' + APP_NAME,
          click: () => dialog.showMessageBox(win, {
            type: 'info',
            title: 'About ' + APP_NAME,
            message: APP_NAME + '  v' + app.getVersion(),
            detail: 'Wind (Ch. 26–30) and tornado (Ch. 32) design loads to ASCE/SEI 7-22.\n\nBy Hassan Tahir and Qazi Abdul Moeed.'
          })
        }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---------------------------------------------------------------------------
// Auto-update from GitHub Releases (github.com/hassantahir275/TornaWind).
// On start-up the app checks quietly; if a newer release exists the user is
// asked, and nothing is downloaded until they press "Update now".
// ---------------------------------------------------------------------------
let manualCheck = false;   // true when the user chose Help > Check for Updates
let updateBusy = false;    // a check or download is in progress

function log(...a) {
  try {
    fs.appendFileSync(path.join(app.getPath('userData'), 'updater.log'),
      new Date().toISOString() + ' ' + a.map(String).join(' ') + '\n');
  } catch (e) { }
}

function setupUpdater() {
  if (!app.isPackaged) return; // updates only apply to the installed program

  autoUpdater.autoDownload = false;          // wait for the user's "Update now"
  autoUpdater.autoInstallOnAppQuit = true;   // a downloaded update installs on exit
  autoUpdater.logger = { info: log, warn: log, error: log, debug: () => { } };

  // For testing only: point the updater at a local folder served over HTTP.
  if (/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(process.env.TORNAWIND_UPDATE_URL || '')) {
    autoUpdater.setFeedURL({ provider: 'generic', url: process.env.TORNAWIND_UPDATE_URL });
  }

  autoUpdater.on('update-available', async (info) => {
    const notes = typeof info.releaseNotes === 'string'
      ? info.releaseNotes.replace(/<[^>]+>/g, '').trim().slice(0, 800) : '';
    const { response } = await dialog.showMessageBox(win, {
      type: 'info',
      title: 'Update available',
      message: `${APP_NAME} ${info.version} is available`,
      detail: `You have version ${app.getVersion()}.` + (notes ? `\n\nWhat's new:\n${notes}` : '') +
        '\n\nDownload and install it now?',
      buttons: ['Update now', 'Later'],
      defaultId: 0,
      cancelId: 1
    });
    if (response === 0) {
      if (win) win.setTitle(`${APP_NAME} — downloading update ${info.version}…`);
      autoUpdater.downloadUpdate().catch(err => showUpdateError(err, true));
    } else {
      updateBusy = false;
    }
  });

  autoUpdater.on('update-not-available', () => {
    updateBusy = false;
    if (manualCheck) {
      dialog.showMessageBox(win, {
        type: 'info', title: 'No updates',
        message: `You're up to date`,
        detail: `${APP_NAME} ${app.getVersion()} is the latest version.`
      });
    }
  });

  autoUpdater.on('download-progress', (p) => {
    if (!win) return;
    win.setProgressBar(p.percent / 100);
    win.setTitle(`${APP_NAME} — downloading update… ${Math.round(p.percent)}%`);
  });

  autoUpdater.on('update-downloaded', async (info) => {
    updateBusy = false;
    if (win) { win.setProgressBar(-1); win.setTitle(WINDOW_TITLE); }
    const { response } = await dialog.showMessageBox(win, {
      type: 'info',
      title: 'Update ready',
      message: `${APP_NAME} ${info.version} is ready to install`,
      detail: 'TornaWind will close, install the update and reopen by itself ' +
        '(this takes about half a minute). Your inputs are kept.\n\n' +
        'If you choose Later, the update installs when you close the program.',
      buttons: ['Restart and update', 'Later'],
      defaultId: 0,
      cancelId: 1
    });
    if (response === 0) setImmediate(() => autoUpdater.quitAndInstall(true, true));
  });

  autoUpdater.on('error', (err) => showUpdateError(err, manualCheck));

  // Quiet check a few seconds after start-up.
  setTimeout(() => checkForUpdates(false), 4000);
}

function checkForUpdates(manual) {
  if (!app.isPackaged) {
    dialog.showMessageBox(win, { type: 'info', title: 'Updates', message: 'Updates are only available in the installed program.' });
    return;
  }
  if (updateBusy) {
    if (manual) dialog.showMessageBox(win, { type: 'info', title: 'Updates', message: 'An update check or download is already in progress.' });
    return;
  }
  manualCheck = manual;
  updateBusy = true;
  autoUpdater.checkForUpdates().catch(err => showUpdateError(err, manual));
}

function showUpdateError(err, tell) {
  updateBusy = false;
  log('update error:', err && (err.stack || err.message || err));
  if (win) { win.setProgressBar(-1); win.setTitle(WINDOW_TITLE); }
  if (!tell) return; // stay quiet about failed background checks (e.g. offline)
  dialog.showMessageBox(win, {
    type: 'warning',
    title: 'Update failed',
    message: 'Could not check for or download the update.',
    detail: 'Please check your internet connection and try again later.\n\n' +
      String(err && err.message || err).slice(0, 300)
  });
}

app.on('window-all-closed', () => app.quit());
