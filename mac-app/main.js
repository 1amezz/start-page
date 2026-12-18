const { app, BrowserWindow, Menu, shell, nativeTheme, ipcMain, screen, WebContentsView } = require('electron');
const path = require('path');

nativeTheme.themeSource = 'dark';

const HOME = 'https://1amezz.github.io/start-page/mac.html';
const ORIGIN = new URL(HOME).origin;

function offlinePage() {
  const html = '<body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;font:15px -apple-system,sans-serif;color:#fff;background:transparent;-webkit-app-region:drag">No connection. Trying again…</body>';
  return 'data:text/html;charset=utf-8,' + encodeURIComponent(html);
}

const api = {};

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

  // Tabs: each tab is the home page (no view) or a site in its own view below the toolbar.
  const tabs = [{ view: null, title: 'New Tab', url: '' }];
  let cur = 0;
  const cur$ = () => tabs[cur];
  const stripOn = () => tabs.length > 1;
  const viewRect = () => { const [w, h] = win.getContentSize(); const y = 88 + (stripOn() ? 38 : 0); return { x: 78, y, width: Math.max(120, w - 78 - 10), height: Math.max(120, h - y - 36) }; };
  const tell = js => { if (!win.isDestroyed()) win.webContents.executeJavaScript(js).catch(() => {}); };
  const syncUrl = () => tell('window.__setUrl&&window.__setUrl(' + JSON.stringify(cur$().url || '') + ')');
  const push = () => tell('window.__tabs&&window.__tabs(' + JSON.stringify({ tabs: tabs.map(t => ({ t: t.title, v: !!t.view })), cur }) + ')');
  const layoutView = () => { const t = cur$(); if (t && t.view && !win.isDestroyed()) t.view.setBounds(viewRect()); };
  const show = () => { tabs.forEach((t, i) => { if (t.view) t.view.setVisible(i === cur); }); layoutView(); push(); };
  const makeView = tab => {
    const v = new WebContentsView({ webPreferences: { contextIsolation: true, sandbox: true } });
    if (v.setBorderRadius) v.setBorderRadius(26);
    win.contentView.addChildView(v);
    const wc = v.webContents;
    wc.setWindowOpenHandler(({ url }) => { newTab(url); return { action: 'deny' }; });
    const nav = (e, u) => { tab.url = u; if (cur$() === tab) syncUrl(); };
    wc.on('did-navigate', nav); wc.on('did-navigate-in-page', nav);
    wc.on('page-title-updated', (e, t) => { tab.title = t || 'New Tab'; push(); });
    wc.on('focus', () => { app.focus({ steal: true }); win.moveTop(); });
    return v;
  };
  const dropView = t => { if (t.view) { win.contentView.removeChildView(t.view); t.view.webContents.close(); t.view = null; } };
  function openInView(url) {
    const t = cur$();
    if (!t.view) t.view = makeView(t);
    t.url = url; t.title = url.replace(/^https?:\/\//, '').split('/')[0];
    show(); syncUrl();
    t.view.webContents.loadURL(url);
  }
  function newTab(url) {
    tabs.push({ view: null, title: 'New Tab', url: '' }); cur = tabs.length - 1;
    if (url) openInView(url); else { show(); syncUrl(); }
  }
  function closeTab(i) {
    if (i < 0 || i >= tabs.length) return;
    dropView(tabs[i]); tabs.splice(i, 1);
    if (!tabs.length) tabs.push({ view: null, title: 'New Tab', url: '' });
    if (i < cur) cur--; else if (cur >= tabs.length) cur = tabs.length - 1;
    show(); syncUrl();
  }
  function goHome() { const t = cur$(); dropView(t); t.title = 'New Tab'; t.url = ''; show(); syncUrl(); }
  api.newTab = () => { newTab(); tell("var q=document.getElementById('q');q&&q.focus()"); };
  api.closeTab = () => closeTab(cur);
  api.focusSearch = () => tell("var q=document.getElementById('q');q&&(q.focus(),q.select())");
  win.on('resize', layoutView);
  win.webContents.on('did-finish-load', push);
  win.webContents.on('ipc-message', (e, ch, arg) => {
    const t = cur$(), nh = t.view && t.view.webContents.navigationHistory;
    if (ch === 'start-back') { if (nh && nh.canGoBack()) nh.goBack(); else goHome(); }
    else if (ch === 'start-forward') { if (nh && nh.canGoForward()) nh.goForward(); }
    else if (ch === 'start-home') goHome();
    else if (ch === 'start-tab-new') api.newTab();
    else if (ch === 'start-tab-select') { if (arg >= 0 && arg < tabs.length) { cur = arg; show(); syncUrl(); } }
    else if (ch === 'start-tab-close') closeTab(arg);
  });

  // Transparent areas pass clicks through to whatever is behind; the page turns this off over widgets.
  win.setIgnoreMouseEvents(true, { forward: true });
  // While Start sits in the background the page gets no mouse-move events, so check the cursor from here.
  let busy = false;
  const poll = setInterval(() => {
    if (win.isDestroyed()) return clearInterval(poll);
    if (busy || !win.isVisible()) return;
    const p = screen.getCursorScreenPoint(), b = win.getContentBounds();
    if (p.x < b.x || p.y < b.y || p.x >= b.x + b.width || p.y >= b.y + b.height) return;
    if (cur$().view) { const r = viewRect(), x = p.x - b.x, y = p.y - b.y; if (x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height) { win.setIgnoreMouseEvents(false); return; } }
    busy = true;
    win.webContents.executeJavaScript('window.__hit?window.__hit(' + (p.x - b.x) + ',' + (p.y - b.y) + '):false')
      .then(hit => { if (!win.isDestroyed()) win.setIgnoreMouseEvents(!hit, { forward: true }); })
      .catch(() => {}).finally(() => { busy = false; });
  }, 60);
  // Always load the latest page, never a cached copy.
  win.webContents.session.clearCache().finally(() => win.loadURL(HOME));

  // Anything outside the page (searches, sites) opens in the in-window browser area.
  win.webContents.setWindowOpenHandler(({ url }) => { openInView(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(ORIGIN) && !url.startsWith('data:')) { e.preventDefault(); openInView(url); }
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
  if (w && !w.isDestroyed()) { app.focus({ steal: true }); w.show(); w.moveTop(); w.focus(); }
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
      { role: 'minimize' }, { role: 'zoom' }, { type: 'separator' },
      { label: 'New Tab', accelerator: 'CmdOrCtrl+T', click: () => api.newTab && api.newTab() },
      { label: 'Close Tab', accelerator: 'CmdOrCtrl+W', click: () => api.closeTab && api.closeTab() },
      { label: 'Focus Search', accelerator: 'CmdOrCtrl+L', click: () => api.focusSearch && api.focusSearch() },
      { type: 'separator' },
      { label: 'Keep on Top', type: 'checkbox', click: (item, w) => w && w.setAlwaysOnTop(item.checked) }
    ] }
  ]));
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => app.quit());
