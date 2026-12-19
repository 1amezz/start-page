const { app, BrowserWindow, Menu, shell, nativeTheme, ipcMain, screen, WebContentsView } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

nativeTheme.themeSource = 'dark';

const HOME = 'https://1amezz.github.io/start-page/mac.html';
const ORIGIN = new URL(HOME).origin;

function offlinePage() {
  const html = '<body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;font:15px -apple-system,sans-serif;color:#fff;background:transparent;-webkit-app-region:drag">No connection. Trying again…</body>';
  return 'data:text/html;charset=utf-8,' + encodeURIComponent(html);
}

const api = {};
let ytCssCache = null;
function ytCss() {
  if (!ytCssCache) {
    try {
      const bg = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(__dirname, 'yt-bg.jpg')).toString('base64');
      ytCssCache = fs.readFileSync(path.join(__dirname, 'youtube.css'), 'utf8').split('__BG__').join(bg);
    } catch (e) { ytCssCache = ''; }
  }
  return ytCssCache;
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

  // Tabs: each tab is the home page (no view) or a site in its own view below the toolbar.
  const pinFile = path.join(app.getPath('userData'), 'pinned.json');
  let saved = [];
  try { saved = JSON.parse(fs.readFileSync(pinFile, 'utf8')); } catch (e) {}
  const tabs = saved.filter(x => x && typeof x.url === 'string' && /^https?:/.test(x.url)).map(x => ({ view: null, title: String(x.title || x.url), url: x.url, pinned: true }));
  tabs.push({ view: null, title: 'New Tab', url: '' });
  let cur = tabs.length - 1;
  const savePins = () => { try { fs.writeFileSync(pinFile, JSON.stringify(tabs.filter(t => t.pinned && t.url).map(t => ({ url: t.url, title: t.title })))); } catch (e) {} };
  const cur$ = () => tabs[cur];
  const stripOn = () => tabs.length > 1;
  const viewRect = () => { const [w, h] = win.getContentSize(); const y = 88 + (stripOn() ? 38 : 0); return { x: 78, y, width: Math.max(120, w - 78 - 10), height: Math.max(120, h - y - 36) }; };
  const tell = js => { if (!win.isDestroyed()) win.webContents.executeJavaScript(js).catch(() => {}); };
  const syncUrl = () => tell('window.__setUrl&&window.__setUrl(' + JSON.stringify(cur$().now || cur$().url || '') + ')');
  const push = () => tell('window.__tabs&&window.__tabs(' + JSON.stringify({ tabs: tabs.map(t => ({ t: t.title, v: !!t.view, p: !!t.pinned, h: (t.url ? new URL(t.url).hostname.replace(/^www\./, '') : (t.title || '?')).charAt(0).toUpperCase() })), cur }) + ')');
  const layoutView = () => { const t = cur$(); if (t && t.view && !win.isDestroyed()) t.view.setBounds(viewRect()); };
  const show = () => {
    const c = cur$();
    if (c && c.pinned && !c.view && c.url) { c.view = makeView(c); c.view.webContents.loadURL(c.url); }
    tabs.forEach((t, i) => { if (t.view) t.view.setVisible(i === cur); }); layoutView(); push(); };
  const makeView = tab => {
    const v = new WebContentsView({ webPreferences: { contextIsolation: true, sandbox: true } });
    if (v.setBorderRadius) v.setBorderRadius(26);
    win.contentView.addChildView(v);
    const wc = v.webContents;
    wc.setWindowOpenHandler(({ url }) => { newTab(url); return { action: 'deny' }; });
    const nav = (e, u) => { tab.now = u; if (!tab.pinned) { tab.url = u; } if (cur$() === tab) syncUrl(); };
    wc.on('did-navigate', nav); wc.on('did-navigate-in-page', nav);
    wc.on('page-title-updated', (e, t) => { tab.title = t || 'New Tab'; push(); if (tab.pinned) savePins(); });
    wc.on('focus', () => { app.focus({ steal: true }); win.moveTop(); });
    wc.on('dom-ready', () => {
      const yt = /(^|\.)youtube\.com$/.test(new URL(wc.getURL()).hostname);
      v.setBackgroundColor(yt ? '#00000000' : '#ffffff');     // YouTube is see-through; other sites keep a normal page
      if (yt) wc.insertCSS(ytCss()).catch(() => {});
    });
    return v;
  };
  const dropView = t => { if (t.view) { win.contentView.removeChildView(t.view); t.view.webContents.close(); t.view = null; } };
  function openInView(url) {
    const t = cur$();
    if (!t.view) t.view = makeView(t);
    t.url = url; t.now = url; t.title = url.replace(/^https?:\/\//, '').split('/')[0];
    show(); syncUrl();
    t.view.webContents.loadURL(url);
  }
  function newTab(url) {
    tabs.push({ view: null, title: 'New Tab', url: '' }); cur = tabs.length - 1;
    if (url) openInView(url); else { show(); syncUrl(); }
  }
  function closeTab(i) {
    if (i < 0 || i >= tabs.length) return;
    dropView(tabs[i]); tabs.splice(i, 1); savePins();
    if (!tabs.length) tabs.push({ view: null, title: 'New Tab', url: '' });
    if (i < cur) cur--; else if (cur >= tabs.length) cur = tabs.length - 1;
    show(); syncUrl();
  }
  function goHome() {
    const t = cur$();
    if (t.pinned) { if (t.view) { t.now = t.url; t.view.webContents.loadURL(t.url); } return; }   // a pinned tab's home is its own page
    dropView(t); t.title = 'New Tab'; t.url = ''; t.now = ''; show(); syncUrl();
  }
  function togglePin(i) {
    const t = tabs[i]; if (!t || (!t.pinned && !t.url)) return;
    const was = tabs[cur];
    t.pinned = !t.pinned;
    tabs.splice(i, 1);
    const n = tabs.filter(x => x.pinned).length;
    tabs.splice(t.pinned ? n : n, 0, t);
    cur = tabs.indexOf(was);
    savePins(); show();
  }
  api.newTab = () => { newTab(); tell("var q=document.getElementById('q');q&&q.focus()"); };
  api.closeTab = () => closeTab(cur);
  api.togglePin = () => togglePin(cur);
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
    else if (ch === 'start-tab-menu') {
      const x = tabs[arg]; if (!x) return;
      Menu.buildFromTemplate([
        { label: x.pinned ? 'Unpin Tab' : 'Pin Tab', enabled: x.pinned || !!x.url, click: () => togglePin(arg) },
        { label: 'Close Tab', click: () => closeTab(arg) }
      ]).popup({ window: win });
    }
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

  // ---- Now-playing bridge for the Island app (~/.island-media out, ~/.island-cmd in) ----
  const MEDIA_F = path.join(os.homedir(), '.island-media'), CMD_F = path.join(os.homedir(), '.island-cmd');
  const PROBE = `(async () => {
    const vs = Array.from(document.querySelectorAll('video')).filter(x => x.readyState > 0 && isFinite(x.duration) && x.duration > 5);
    const v = vs.find(x => !x.paused && !x.muted && x.volume > 0) || vs[0];
    if (!v) return null;
    if (!v.paused && !v.muted && !window.__lvlTried) {
      window.__lvlTried = true;
      try {
        const C = new (window.AudioContext || window.webkitAudioContext)();
        if (C.state !== 'running') await C.resume();
        if (C.state === 'running') {
          const s = C.createMediaElementSource(v), a = C.createAnalyser(); a.fftSize = 512; s.connect(a); a.connect(C.destination);
          const d = new Uint8Array(a.frequencyBinCount); a.smoothingTimeConstant = 0.55;
          const edges = [1, 2, 4, 7, 12, 22, 45, 110], pk = [30, 30, 30, 30, 30, 30, 30], av = [0, 0, 0, 0, 0, 0, 0];
          window.__lvl = () => { a.getByteFrequencyData(d); const o = []; for (let i = 0; i < 7; i++) { let t = 0; const n = edges[i + 1] - edges[i]; for (let j = edges[i]; j < edges[i + 1]; j++) t += d[j]; t /= n; pk[i] = Math.max(t, pk[i] * 0.992, 30); av[i] = av[i] * 0.88 + t * 0.12; o.push(Math.max(0, Math.min(1, (t / pk[i]) * 0.5 + ((t - av[i]) / pk[i]) * (i < 3 ? 4.2 : 2) + (i < 3 ? 0.04 : 0.02)))); } return o; };
        } else C.close();
      } catch (e) {}
    }
    const md = navigator.mediaSession && navigator.mediaSession.metadata;
    const art = md && md.artwork && md.artwork.length ? md.artwork[md.artwork.length - 1].src : '';
    return { playing: !v.paused && !v.ended && !v.muted && v.volume > 0, title: (md && md.title) || document.title.replace(/ - YouTube$/, ''), artist: (md && md.artist) || '', art: art };
  })()`;
  let mTab = null, mInfo = null, lastMediaStr = '';
  const writeMedia = (lv) => {
    try {
      if (!mInfo) { if (lastMediaStr) { lastMediaStr = ''; fs.rmSync(MEDIA_F, { force: true }); } return; }
      lastMediaStr = JSON.stringify(Object.assign({ app: 'Start', state: mInfo.playing ? 'playing' : 'paused', ts: Date.now(), levels: lv || null }, { title: mInfo.title, artist: mInfo.artist, art: mInfo.art }));
      fs.writeFileSync(MEDIA_F, lastMediaStr);
    } catch (e) {}
  };
  let scanning = false;
  const scan = setInterval(async () => {
    if (win.isDestroyed()) return clearInterval(scan);
    if (scanning) return; scanning = true;
    try {
      const res = await Promise.all(tabs.map(t => (t.view && !t.view.webContents.isDestroyed() ? t.view.webContents.executeJavaScript(PROBE).catch(() => null) : Promise.resolve(null))));
      let idx = res.findIndex((r, i) => r && r.playing && i === cur);
      if (idx < 0) idx = res.findIndex(r => r && r.playing);
      if (idx < 0 && mTab && tabs.indexOf(mTab) >= 0 && res[tabs.indexOf(mTab)]) idx = tabs.indexOf(mTab);
      if (idx < 0) idx = res.findIndex((r, i) => r && i === cur);
      mTab = idx >= 0 ? tabs[idx] : null; mInfo = idx >= 0 ? res[idx] : null;
      if (!mInfo || !mInfo.playing) writeMedia(null);
    } catch (e) {} finally { scanning = false; }
  }, 350);
  const lvl = setInterval(async () => {
    if (win.isDestroyed()) return clearInterval(lvl);
    if (!mTab || !mInfo || !mInfo.playing || !mTab.view || mTab.view.webContents.isDestroyed()) return;
    let lv = null; try { lv = await mTab.view.webContents.executeJavaScript('window.__lvl?window.__lvl():null'); } catch (e) {}
    writeMedia(lv);
  }, 60);
  let lastCmd = Date.now();
  fs.watchFile(CMD_F, { interval: 80 }, () => {
    try {
      const c = JSON.parse(fs.readFileSync(CMD_F, 'utf8')); if (!c || c.ts <= lastCmd) return; lastCmd = c.ts;
      if (!mTab || !mTab.view || mTab.view.webContents.isDestroyed()) { try { fs.writeFileSync(path.join(os.homedir(), '.island-cmd-log'), new Date().toISOString() + ' ' + c.cmd + ' -> no media tab\n', { flag: 'a' }); } catch (e) {} return; }
      const js = { playpause: "(()=>{const v=[...document.querySelectorAll('video')].find(x=>x.duration>5);if(!v)return 'pp:novideo';v.paused?v.play():v.pause();return 'pp:ok'})()",
        next: "(()=>{const b=document.querySelector('.ytp-next-button');if(b&&getComputedStyle(b).display!=='none'&&!b.hasAttribute('aria-disabled')){b.click();return 'next:ytp'}const cur=location.href;const a=[...document.querySelectorAll('#related a[href*=\"watch?v=\"], #secondary a[href*=\"watch?v=\"], ytd-watch-next-secondary-results-renderer a[href*=\"watch?v=\"]')].find(x=>x.href&&x.href!==cur&&x.offsetParent!==null&&!/list=/.test(x.href)||false)||[...document.querySelectorAll('a[href*=\"watch?v=\"]')].find(x=>x.href&&x.href.split('&')[0]!==cur.split('&')[0]&&x.offsetParent!==null);if(!a)return 'next:none';const h=a.href;a.click();setTimeout(()=>{if(location.href===cur)location.href=h},1500);return 'next:related '+h})()",
        prev: "(()=>{const b=document.querySelector('.ytp-prev-button');const v=[...document.querySelectorAll('video')].find(x=>x.duration>5);if(b&&getComputedStyle(b).display!=='none'&&!b.hasAttribute('aria-disabled')){b.click();return 'prev:ytp'}if(v&&v.currentTime>4){v.currentTime=0;return 'prev:restart'}history.back();return 'prev:back'})()" }[c.cmd];
      const logr = (r) => { try { fs.writeFileSync(path.join(os.homedir(), '.island-cmd-log'), new Date().toISOString() + ' ' + c.cmd + ' -> ' + r + '\n', { flag: 'a' }); } catch (e) {} };
      if (js) mTab.view.webContents.executeJavaScript(js).then(logr).catch((e) => logr('error ' + e.message)); else logr('no js');
    } catch (e) {}
  });
  win.on('closed', () => { try { fs.rmSync(MEDIA_F, { force: true }); } catch (e) {} fs.unwatchFile(CMD_F); });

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
      { label: 'Pin / Unpin Tab', accelerator: 'CmdOrCtrl+Shift+P', click: () => api.togglePin && api.togglePin() },
      { label: 'Focus Search', accelerator: 'CmdOrCtrl+L', click: () => api.focusSearch && api.focusSearch() },
      { type: 'separator' },
      { label: 'Keep on Top', type: 'checkbox', click: (item, w) => w && w.setAlwaysOnTop(item.checked) }
    ] }
  ]));
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => app.quit());
