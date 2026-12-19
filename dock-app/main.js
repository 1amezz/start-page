const { app, BrowserWindow, screen, ipcMain, nativeImage, Tray, Menu, shell } = require('electron');
const { execFile, exec } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');

const CFG = path.join(os.homedir(), '.glassdock.json');
let cfg = { hideDock: false, style: 'lens' };
try { cfg = Object.assign(cfg, JSON.parse(fs.readFileSync(CFG, 'utf8'))); } catch (e) {}
const saveCfg = () => { try { fs.writeFileSync(CFG, JSON.stringify(cfg)); } catch (e) {} };

const CT = '/System/Library/CoreServices/CoreTypes.bundle/Contents/Resources/';
const ITEMS = [
  { id: 'safari', label: 'Safari', app: '/Applications/Safari.app' },
  { id: 'messages', label: 'Messages', app: '/System/Applications/Messages.app' },
  { id: 'facetime', label: 'FaceTime', app: '/System/Applications/FaceTime.app' },
  { id: 'appstore', label: 'App Store', app: '/System/Applications/App Store.app' },
  { id: 'settings', label: 'Settings', app: '/System/Applications/System Settings.app' },
  { id: 'github', label: 'GitHub', url: 'https://github.com', svg: 'github' },
  { id: 'apps', label: 'Apps', app: '/System/Applications/Apps.app' },
  { id: 'finder', label: 'Finder', app: '/System/Library/CoreServices/Finder.app' },
  { id: 'claude', label: 'Claude', app: '/Applications/Claude.app' },
  { id: 'trash', label: 'Trash', trash: true }
];

let win, tray, icons = {}, trashFull = false;

function sh(cmd) { return new Promise(r => exec(cmd, { timeout: 8000 }, (e, o) => r(e ? '' : String(o)))); }

async function iconFor(file) {
  try { file = require('fs').realpathSync(file); } catch (e) {}
  try {
    const img = await nativeImage.createThumbnailFromPath(file, { width: 256, height: 256 });
    if (img && !img.isEmpty()) return img.toDataURL();
  } catch (e) {}
  try {
    const img = await app.getFileIcon(file, { size: 'large' });
    if (img && !img.isEmpty()) return img.toDataURL();
  } catch (e) {}
  return '';
}

async function loadIcons() {
  for (const it of ITEMS) {
    if (it.svg) continue;
    if (it.trash) {
      icons.trash = await iconFor(CT + 'TrashIcon.icns');
      icons.trashFull = await iconFor(CT + 'FullTrashIcon.icns');
    } else if (fs.existsSync(it.app)) icons[it.id] = await iconFor(it.app);
  }
}

async function pollTrash() {
  const o = (await sh(`osascript -e 'tell application "Finder" to count items of trash'`)).trim();
  const full = parseInt(o, 10) > 0;
  if (o !== '' && full !== trashFull) { trashFull = full; if (win) win.webContents.send('trash', full); }
}

function setIgnore(ignore) { if (win) win.setIgnoreMouseEvents(ignore, { forward: true }); }

function place() {
  const d = screen.getPrimaryDisplay(), b = d.bounds;
  const W = Math.min(b.width, 1600), H = 190;
  win.setBounds({ x: Math.round(b.x + (b.width - W) / 2), y: b.y + b.height - H, width: W, height: H });
}

function createWin() {
  win = new BrowserWindow({
    width: 900, height: 190, frame: false, transparent: true, hasShadow: false, resizable: false,
    focusable: false, skipTaskbar: true, alwaysOnTop: true, show: false, backgroundColor: '#00000000',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true }
  });
  win.setAlwaysOnTop(true, 'floating');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false });
  place();
  setIgnore(true);
  win.loadFile('index.html');
  win.webContents.on('did-finish-load', () => {
    win.webContents.send('init', {
      items: ITEMS.map(i => ({ id: i.id, label: i.label, svg: i.svg || null, icon: icons[i.id] || '' })),
      trash: icons.trash, trashFull: icons.trashFull, full: trashFull, style: cfg.style
    });
    win.showInactive();
  });
  setInterval(() => {
    if (!win || win.isDestroyed()) return;
    const p = screen.getCursorScreenPoint(), b = win.getBounds();
    win.webContents.send('cursor', { x: p.x - b.x, y: p.y - b.y });
  }, 16);
}

/* macOS Dock hiding */
function applyDock() {
  if (cfg.hideDock) {
    exec('defaults write com.apple.dock autohide -bool true && defaults write com.apple.dock autohide-delay -float 1000 && killall Dock');
  } else {
    exec('defaults delete com.apple.dock autohide-delay; ' + (cfg.origAutohide === false ? 'defaults write com.apple.dock autohide -bool false; ' : '') + 'killall Dock');
  }
}

function setStyle(v) { cfg.style = v; saveCfg(); if (win) win.webContents.send('style', v); }

function buildMenu() {
  const m = Menu.buildFromTemplate([
    { label: 'Look', enabled: false },
    { label: 'Lens (black pill)', type: 'radio', checked: cfg.style === 'lens', click: () => setStyle('lens') },
    { label: 'Glass (original)', type: 'radio', checked: cfg.style === 'glass', click: () => setStyle('glass') },
    { type: 'separator' },
    { label: 'Hide macOS Dock', type: 'checkbox', checked: !!cfg.hideDock, click: it => { cfg.hideDock = it.checked; saveCfg(); applyDock(); } },
    { label: 'Open at login', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin, click: it => app.setLoginItemSettings({ openAtLogin: it.checked }) },
    { type: 'separator' },
    { label: 'Quit GlassDock', click: () => app.quit() }
  ]);
  return m;
}

function trayIcon() {
  // 18x18 template glyph: a rounded pill
  const w = 36, h = 36, buf = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const inX = x >= 3 && x < 33, inY = y >= 11 && y < 25;
    let a = 0;
    if (inX && inY) {
      const cx = Math.min(Math.max(x, 14), 22), cy = 18;
      const dx = x < 14 ? 14 - x : x > 22 ? x - 22 : 0;
      a = dx * dx + (y - cy) * (y - cy) <= 49 ? 255 : 0;
    }
    const i = (y * w + x) * 4; buf[i] = 0; buf[i + 1] = 0; buf[i + 2] = 0; buf[i + 3] = a;
  }
  const img = nativeImage.createFromBitmap(buf, { width: w, height: h, scaleFactor: 2 });
  img.setTemplateImage(true);
  return img;
}

ipcMain.on('dock-hover', (e, over) => setIgnore(!over));
ipcMain.on('dock-menu', () => { if (tray) tray.popUpContextMenu(buildMenu()); });
ipcMain.on('dock-launch', (e, id) => {
  if (id === 'search') return showSearch();
  if (typeof id === 'string' && id.startsWith('app:')) { const x = extras.find(z => z.id === id); if (x) execFile('open', [x.path]); return; }
  const it = ITEMS.find(i => i.id === id); if (!it) return;
  if (it.url) shell.openExternal(it.url);
  else if (it.trash) execFile('osascript', ['-e', 'tell application "Finder" to activate', '-e', 'tell application "Finder" to open trash']);
  else execFile('open', [it.app]);
});

app.dock && app.dock.hide();
app.whenReady().then(async () => {
  if (cfg.origAutohide === undefined) {
    const v = (await sh('defaults read com.apple.dock autohide')).trim();
    cfg.origAutohide = v === '1'; saveCfg();
  }
  await loadIcons();
  createWin();
  tray = new Tray(trayIcon());
  tray.setToolTip('GlassDock');
  tray.setContextMenu(buildMenu());
  if (cfg.hideDock) applyDock();
  setTimeout(pollTrash, 1500); setInterval(pollTrash, 6000);
  screen.on('display-metrics-changed', place);
  if (!app.getLoginItemSettings().openAtLogin && !cfg.loginAsked) { app.setLoginItemSettings({ openAtLogin: true }); cfg.loginAsked = true; saveCfg(); }
});
app.on('will-quit', () => { if (cfg.hideDock) { try { require('child_process').execSync('defaults delete com.apple.dock autohide-delay; killall Dock'); } catch (e) {} } });
app.on('window-all-closed', e => e.preventDefault && e.preventDefault());


/* ---- search ---- */
// macOS will not launch Spotlight from another app, so the search button opens this small search window.
const SIG = path.join(os.homedir(), '.glass-search');
let swin = null, appList = null;
function listApps() {
  if (appList) return appList;
  appList = [];
  [ '/Applications', '/Applications/Utilities', '/System/Applications', '/System/Applications/Utilities', path.join(os.homedir(), 'Applications'), '/System/Library/CoreServices/Applications' ].forEach(d => {
    try { fs.readdirSync(d).forEach(f => { if (f.endsWith('.app')) appList.push({ name: f.slice(0, -4), path: path.join(d, f) }); }); } catch (e) {}
  });
  setTimeout(() => { appList = null; }, 5 * 60 * 1000);
  return appList;
}
function showSearch() {
  const d = screen.getPrimaryDisplay().workArea;
  if (!swin || swin.isDestroyed()) {
    swin = new BrowserWindow({
      width: 640, height: 400, x: Math.round(d.x + (d.width - 640) / 2), y: Math.round(d.y + d.height * 0.2),
      frame: false, transparent: true, hasShadow: false, resizable: false, alwaysOnTop: true, skipTaskbar: true, show: false,
      webPreferences: { preload: path.join(__dirname, 'search-preload.js'), contextIsolation: true }
    });
    swin.setAlwaysOnTop(true, 'screen-saver');
    swin.loadFile(path.join(__dirname, 'search.html'));
    swin.on('blur', () => { if (swin && !swin.isDestroyed()) swin.hide(); });
  }
  swin.setPosition(Math.round(d.x + (d.width - 640) / 2), Math.round(d.y + d.height * 0.2));
  swin.show(); app.focus({ steal: true }); swin.focus();
  swin.webContents.send('show');
}
ipcMain.on('sq-close', () => { if (swin && !swin.isDestroyed()) swin.hide(); });
ipcMain.on('sq-open', (e, r) => {
  if (swin && !swin.isDestroyed()) swin.hide();
  if (!r) return;
  if (r.kind === 'App') execFile('open', [r.path]);
  else if (r.kind === 'Web' && /^https?:\/\//.test(r.url)) shell.openExternal(r.url);
  else if (r.path) shell.openPath(r.path);
});
ipcMain.handle('sq-query', async (e, q) => {
  q = String(q || '').slice(0, 200); const ql = q.toLowerCase(); const out = [];
  const apps = listApps().filter(a => a.name.toLowerCase().includes(ql))
    .sort((a, b) => (b.name.toLowerCase().startsWith(ql) - a.name.toLowerCase().startsWith(ql)) || a.name.length - b.name.length).slice(0, 5);
  for (const a of apps) out.push({ name: a.name, kind: 'App', path: a.path, icon: await iconFor(a.path) });
  const isUrl = /^(https?:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}(\/\S*)?$/i.test(q);
  if (isUrl) out.push({ name: 'Open ' + q, kind: 'Web', glyph: '↗', url: /^https?:/i.test(q) ? q : 'https://' + q });
  out.push({ name: 'Search the web for "' + q + '"', kind: 'Web', glyph: '🔍', url: 'https://www.google.com/search?q=' + encodeURIComponent(q) });
  if (q.length >= 2) {
    const files = await new Promise(res => execFile('mdfind', ['-onlyin', os.homedir(), '-name', q], { timeout: 2500 }, (err, o) => res(err ? [] : String(o).split('\n').filter(x => x && !/\/Library\//.test(x) && !x.endsWith('.app')).slice(0, 4))));
    files.forEach(f => out.push({ name: path.basename(f), kind: 'File', path: f, glyph: '📄' }));
  }
  return out.slice(0, 10);
});
setInterval(() => { try { const m = fs.statSync(SIG).mtimeMs; if (m > (global.__sigM || 0)) { const first = global.__sigM === undefined; global.__sigM = m; if (!first) showSearch(); } } catch (e) { if (global.__sigM === undefined) global.__sigM = 0; } }, 300);


/* ---- running apps (dots under open apps, and open apps that are not pinned) ---- */
let extras = [], runSet = new Set(), extraIcons = {};
const real = p => { try { return fs.realpathSync(p); } catch (e) { return p; } };
function parseApps(out) {
  const list = [];
  String(out).split(/\n(?=\s*\d+\) )/).forEach(b => {
    const n = b.match(/^\s*\d+\) "(.*?)" ASN/), p = b.match(/bundle path="(.*?)"/), t = b.match(/type="(\w+)"/);
    if (n && p && t && t[1] === 'Foreground') list.push({ name: n[1], path: real(p[1]) });
  });
  return list;
}
async function pollRunning() {
  const out = await new Promise(r => execFile('lsappinfo', ['list'], { maxBuffer: 8e6, timeout: 4000 }, (e, o) => r(e ? '' : o)));
  if (!out) return;
  const apps = parseApps(out);
  const pinned = new Map(); ITEMS.forEach(it => { if (it.app) pinned.set(real(it.app), it.id); });
  runSet = new Set(apps.map(a => a.path));
  const runIds = [], ex = [];
  for (const a of apps) {
    if (pinned.has(a.path)) runIds.push(pinned.get(a.path));
    else if (!/GlassDock|\/Island\.app|\/Home\.app|\/Flow\.app/.test(a.path)) ex.push(a);
  }
  extras = [];
  for (const a of ex.slice(0, 8)) {
    if (extraIcons[a.path] === undefined) extraIcons[a.path] = await iconFor(a.path);
    extras.push({ id: 'app:' + a.path, label: a.name, path: a.path, icon: extraIcons[a.path] });
  }
  if (win && !win.isDestroyed()) win.webContents.send('running', { ids: runIds, extras: extras.map(({ id, label, icon }) => ({ id, label, icon })) });
}
ipcMain.on('dock-item-menu', (e, id) => {
  let it = ITEMS.find(i => i.id === id), p = it && it.app ? real(it.app) : null, name = it ? it.label : '';
  if (typeof id === 'string' && id.startsWith('app:')) { const x = extras.find(z => z.id === id); if (x) { p = x.path; name = x.label; } }
  if (!p && !(it && (it.url || it.trash))) return;
  const running = p && runSet.has(p);
  const m = [{ label: 'Open', click: () => (id === 'trash' || (it && it.url)) ? ipcMain.emit('dock-launch', {}, id) : execFile('open', [p]) }];
  if (p) m.push({ label: 'Show in Finder', click: () => shell.showItemInFolder(p) });
  if (running) { m.push({ type: 'separator' }); m.push({ label: 'Quit ' + name, click: () => execFile('osascript', ['-e', `tell application "${name.replace(/"/g, '')}" to quit`]) }); }
  Menu.buildFromTemplate(m).popup();
});
app.whenReady().then(() => { setTimeout(pollRunning, 1200); setInterval(pollRunning, 2000); });

/* ---- hide the dock while another app is full screen ---- */
const FS_JS = `ObjC.import('CoreGraphics'); ObjC.import('AppKit');
var list = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo(0x1 | 0x10, 0)));
var scr = $.NSScreen.mainScreen.frame, W = scr.size.width, H = scr.size.height, out = [];
list.forEach(function (w) {
  var b = w.kCGWindowBounds; if (!b || w.kCGWindowLayer !== 0) return;
  if (Math.abs(b.X) < 2 && Math.abs(b.Y) < 2 && Math.abs(b.Width - W) < 3 && Math.abs(b.Height - H) < 3) out.push(w.kCGWindowOwnerName);
});
out.join(',');`;
let fsHidden = false, fsBusy = false;
function pollFullscreen() {
  if (fsBusy) return; fsBusy = true;
  execFile('osascript', ['-l', 'JavaScript', '-e', FS_JS], { timeout: 4000 }, (err, out) => {
    fsBusy = false;
    if (err || !win || win.isDestroyed()) return;
    const owners = String(out).trim().split(',').filter(x => x && !/^(GlassDock|Island|Home|Flow|Electron|Dock|Window Server|Wallpaper)/i.test(x));
    const full = owners.length > 0;
    if (full && !fsHidden) { fsHidden = true; win.hide(); }
    else if (!full && fsHidden) { fsHidden = false; win.showInactive(); }
  });
}
app.whenReady().then(() => setInterval(pollFullscreen, 1000));
