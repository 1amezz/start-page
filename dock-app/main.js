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
  const W = 900, H = 190;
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
  if (id === 'search') return execFile('open', ['-a', 'Spotlight']);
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
