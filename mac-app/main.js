const { app, BrowserWindow, Menu, shell, nativeTheme, ipcMain, screen } = require('electron');
const path = require('path');

nativeTheme.themeSource = 'dark';

const HOME = 'https://1amezz.github.io/start-page/mac.html';
const ORIGIN = new URL(HOME).origin;

function offlinePage() {
  const html = '<body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;font:15px -apple-system,sans-serif;color:#fff;background:transparent;-webkit-app-region:drag">No connection. Trying again…</body>';
  return 'data:text/html;charset=utf-8,' + encodeURIComponent(html);
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1120,
    height: 760,
    minWidth: 380,
    minHeight: 320,
    frame: false,                      // no title bar and no red/yellow/green buttons
    transparent: true,                 // no window background: only the widgets are drawn
    hasShadow: false,
    backgroundColor: '#00000000',
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, acceptFirstMouse: true, preload: path.join(__dirname, 'preload.js') }
  });

  // Transparent areas pass clicks through to whatever is behind; the page turns this off over widgets.
  win.setIgnoreMouseEvents(true, { forward: true });
  // While Start sits in the background the page gets no mouse-move events, so check the cursor from here.
  let busy = false;
  const poll = setInterval(() => {
    if (win.isDestroyed()) return clearInterval(poll);
    if (busy || win.isFocused() || !win.isVisible()) return;
    const p = screen.getCursorScreenPoint(), b = win.getContentBounds();
    if (p.x < b.x || p.y < b.y || p.x >= b.x + b.width || p.y >= b.y + b.height) return;
    busy = true;
    win.webContents.executeJavaScript('window.__hit?window.__hit(' + (p.x - b.x) + ',' + (p.y - b.y) + '):false')
      .then(hit => { if (!win.isDestroyed()) win.setIgnoreMouseEvents(!hit, { forward: true }); })
      .catch(() => {}).finally(() => { busy = false; });
  }, 60);
  // Always load the latest page, never a cached copy.
  win.webContents.session.clearCache().finally(() => win.loadURL(HOME));

  // Start is a launcher: anything outside the page opens in your default browser.
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(ORIGIN) && !url.startsWith('data:')) { e.preventDefault(); shell.openExternal(url); }
  });

  // No internet: show a note and retry.
  win.webContents.on('did-fail-load', (e, code, desc, url, isMainFrame) => {
    if (!isMainFrame || code === -3) return;
    win.setIgnoreMouseEvents(false);
    win.loadURL(offlinePage());
    setTimeout(() => { if (!win.isDestroyed()) win.loadURL(HOME); }, 5000);
  });
}

ipcMain.on('start-ignore', (e, v) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (w && !w.isDestroyed()) w.setIgnoreMouseEvents(!!v, { forward: true });
});

ipcMain.on('start-minimize', e => { const w = BrowserWindow.fromWebContents(e.sender); if (w && !w.isDestroyed()) w.minimize(); });

ipcMain.on('start-raise', e => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (w && !w.isDestroyed() && !w.isFocused()) { app.focus({ steal: true }); w.show(); w.moveTop(); w.focus(); }
});
ipcMain.on('start-close', e => { const w = BrowserWindow.fromWebContents(e.sender); if (w) w.close(); });

const dragStart = new WeakMap();
ipcMain.on('start-drag-begin', e => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (w) dragStart.set(w, w.getPosition());
});
ipcMain.on('start-drag-move', (e, dx, dy) => {
  const w = BrowserWindow.fromWebContents(e.sender), p = w && dragStart.get(w);
  if (w && p && !w.isDestroyed()) w.setPosition(Math.round(p[0] + dx), Math.round(p[1] + dy));
});

const sizeStart = new WeakMap();
ipcMain.on('start-resize-begin', e => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (w) sizeStart.set(w, w.getSize());
});
ipcMain.on('start-resize-move', (e, dx, dy) => {
  const w = BrowserWindow.fromWebContents(e.sender), s = w && sizeStart.get(w);
  if (w && s && !w.isDestroyed()) w.setSize(Math.max(380, Math.round(s[0] + dx)), Math.max(320, Math.round(s[1] + dy)));
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { role: 'appMenu' },
    { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'forceReload' }, { role: 'togglefullscreen' }] },
    { label: 'Window', submenu: [
      { role: 'minimize' }, { role: 'zoom' }, { role: 'close' }, { type: 'separator' },
      { label: 'Keep on Top', type: 'checkbox', click: (item, w) => w && w.setAlwaysOnTop(item.checked) }
    ] }
  ]));
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => app.quit());
