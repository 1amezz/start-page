const { app, BrowserWindow, Menu, shell, nativeTheme } = require('electron');

nativeTheme.themeSource = 'dark'; // dark frosted glass, so the white text always reads

const HOME = 'https://1amezz.github.io/start-page/mac.html';
const ORIGIN = new URL(HOME).origin;

function offlinePage() {
  const html = '<body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;font:15px -apple-system,sans-serif;color:#fff;background:transparent;-webkit-app-region:drag">No connection. Trying again…</body>';
  return 'data:text/html;charset=utf-8,' + encodeURIComponent(html);
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1240,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    titleBarStyle: 'hidden',           // no title bar; the traffic lights float over the page
    trafficLightPosition: { x: 18, y: 20 },
    vibrancy: 'hud',                   // real frosted glass: blurs whatever is behind the window
    visualEffectState: 'active',
    backgroundColor: '#00000000',
    hasShadow: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
  });

  win.loadURL(HOME);

  // Start is a launcher: anything outside the page opens in your default browser.
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(ORIGIN) && !url.startsWith('data:')) { e.preventDefault(); shell.openExternal(url); }
  });

  // No internet: show a note and retry.
  win.webContents.on('did-fail-load', (e, code, desc, url, isMainFrame) => {
    if (!isMainFrame || code === -3) return;
    win.loadURL(offlinePage());
    setTimeout(() => { if (!win.isDestroyed()) win.loadURL(HOME); }, 5000);
  });
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { role: 'appMenu' },
    { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'reload' }, { role: 'togglefullscreen' }] },
    { label: 'Window', submenu: [
      { role: 'minimize' }, { role: 'zoom' }, { role: 'close' }, { type: 'separator' },
      { label: 'Keep on Top', type: 'checkbox', click: (item, w) => w && w.setAlwaysOnTop(item.checked) }
    ] }
  ]));
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => app.quit());
