const { app, BrowserWindow, ipcMain, nativeImage, shell, dialog, Tray, Menu } = require('electron');
const { execFile } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');

if (!app.requestSingleInstanceLock()) app.quit();

const HOME = os.homedir();
const CFG = path.join(HOME, '.home-app.json');
const MOCK_DIR = path.join(HOME, 'Home Mockups');
const STATE_F = path.join(HOME, '.island-state'), MEDIA_F = path.join(HOME, '.island-media'), CMD_F = path.join(HOME, '.island-cmd'), LOC_F = path.join(HOME, '.island-loc.json');

const DEF = {
  sites: [
    { n: 'YouTube', u: 'https://www.youtube.com', c: '#ff3b30' }, { n: 'Gmail', u: 'https://mail.google.com', c: '#ea4335' },
    { n: 'Maps', u: 'https://maps.google.com', c: '#34a853' }, { n: 'Drive', u: 'https://drive.google.com', c: '#fbbc04' },
    { n: 'GitHub', u: 'https://github.com', c: '#8b949e' }, { n: 'Claude', u: 'https://claude.ai', c: '#d97757' }
  ],
  tiles: ['claude', 'messages', 'facetime', 'appstore'],
  pills: ['safari', 'finder', 'settings', 'apps']
};
let cfg = Object.assign({}, DEF, { scale: 0.85 });
try { cfg = Object.assign({}, DEF, JSON.parse(fs.readFileSync(CFG, 'utf8'))); cfg.pills = (cfg.pills || DEF.pills).map(k => k === 'start' ? 'safari' : k); } catch (e) { try { fs.writeFileSync(CFG, JSON.stringify(DEF, null, 2)); } catch (e2) {} }

const APPS = {
  claude: { n: 'Claude', sub: 'Ask anything', p: '/Applications/Claude.app', proc: 'Claude' },
  messages: { n: 'Messages', sub: 'Texts & iMessage', p: '/System/Applications/Messages.app', proc: 'Messages' },
  facetime: { n: 'FaceTime', sub: 'Video calls', p: '/System/Applications/FaceTime.app', proc: 'FaceTime' },
  appstore: { n: 'App Store', sub: 'Get apps', p: '/System/Applications/App Store.app', proc: 'App Store' },
  safari: { n: 'Safari', sub: 'Browser', p: '/Applications/Safari.app', proc: 'Safari' },
  finder: { n: 'Finder', sub: 'Files', p: '/System/Library/CoreServices/Finder.app', proc: 'Finder' },
  settings: { n: 'Settings', sub: 'System', p: '/System/Applications/System Settings.app', proc: 'System Settings' },
  clock: { n: 'Clock', sub: 'Time', p: '/System/Applications/Clock.app', proc: 'Clock' },
  weather: { n: 'Weather', sub: 'Forecast', p: '/System/Applications/Weather.app', proc: 'Weather' },
  apps: { n: 'Apps', sub: 'All apps', p: '/System/Applications/Apps.app', proc: 'Apps' }
};

let win;
const send = (ch, d) => { if (win && !win.isDestroyed()) win.webContents.send(ch, d); };

async function iconFor(file) {
  try { file = require('fs').realpathSync(file); } catch (e) {}
  try { const i = await nativeImage.createThumbnailFromPath(file, { width: 128, height: 128 }); if (i && !i.isEmpty()) return i.toDataURL(); } catch (e) {}
  try { const i = await app.getFileIcon(file, { size: 'large' }); if (i && !i.isEmpty()) return i.toDataURL(); } catch (e) {}
  return '';
}

/* ---- mockups folder ---- */
function mockups() {
  try { fs.mkdirSync(MOCK_DIR, { recursive: true }); } catch (e) {}
  let list = [];
  try { list = fs.readdirSync(MOCK_DIR).filter(f => /\.(png|jpe?g|webp|gif|mp4|m4v|mov|webm)$/i.test(f)).sort(); } catch (e) {}
  return list.map(f => ({ name: f.replace(/\.[^.]+$/, ''), path: path.join(MOCK_DIR, f), url: 'file://' + encodeURI(path.join(MOCK_DIR, f)).replace(/#/g, '%23') }));
}
let lastMockKey = '';
function pushMockups(force) {
  const l = mockups(), k = l.map(x => x.path).join('|');
  if (force || k !== lastMockKey) { lastMockKey = k; send('mockups', l); }
}

/* ---- Claude status (Island's state file) ---- */
function pollState() {
  let s = { s: 'idle', t: '' };
  try { const st = fs.statSync(STATE_F); const d = JSON.parse(fs.readFileSync(STATE_F, 'utf8')); if (Date.now() - st.mtimeMs < 20 * 60 * 1000) s = { s: d.s || 'idle', t: d.t || '' }; } catch (e) {}
  send('claude', s);
}

/* ---- running apps ---- */
function pollRunning() {
  execFile('ps', ['-axco', 'command'], { maxBuffer: 4e6 }, (err, out) => {
    if (err) return;
    const set = new Set(out.split('\n').map(x => x.trim()));
    const r = {};
    Object.keys(APPS).forEach(k => { r[k] = set.has(APPS[k].proc); });
    send('running', r);
  });
}

/* ---- now playing ---- */
const PLAYERS = [['Spotify', '/Applications/Spotify.app'], ['Music', '/System/Applications/Music.app']];
const safari = require('./safari-media');
let safariMedia = null;
function pollSafari() { safari.poll(r => { safariMedia = (r && r !== 'blocked') ? r : null; }); }

// The YouTube web app (made with Safari's Add to Dock) holds a "HTMLMediaElement playback" power assertion while a video plays.
const WIN_JS = `ObjC.import('CoreGraphics');
var l = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo(0x1, 0)));
var t = ''; l.forEach(function (w) { if (!t && w.kCGWindowOwnerName === 'YouTube' && w.kCGWindowLayer === 0 && w.kCGWindowName) t = w.kCGWindowName; });
t;`;
let webAppMedia = null;
function pollWebApp() {
  execFile('pmset', ['-g', 'assertions'], { timeout: 3000 }, (err, out) => {
    if (err) return;
    const playing = /\(Web App\):[^\n]*HTMLMediaElement playback/.test(String(out));
    if (!playing) { webAppMedia = null; return; }
    // the window title is the video title; reading it needs Screen Recording permission for this app
    execFile('osascript', ['-l', 'JavaScript', '-e', WIN_JS], { timeout: 4000 }, (e2, o2) => {
      let t = e2 ? '' : String(o2).trim();
      t = t.replace(/\s*[-–|]\s*YouTube\s*$/i, '').trim();
      webAppMedia = { app: 'YouTube', state: 'playing', title: t && t.toLowerCase() !== 'youtube' ? t : 'YouTube', artist: t ? 'YouTube' : 'Playing in the YouTube app', art: '', pos: 0, dur: 0 };
    });
  });
}
let asMedia = null;
function pollMedia() {
  const found = []; let pending = 0;
  PLAYERS.forEach(([name, p]) => {
    if (!fs.existsSync(p)) return;
    pending++;
    const art = name === 'Spotify' ? ' & "|" & artwork url of current track' : ' & "|"';
    const dur = name === 'Spotify' ? '(duration of current track) / 1000' : 'duration of current track';
    const script = `if application "${name}" is running then
tell application "${name}"
if player state is playing then return "playing|" & name of current track & "|" & artist of current track${art} & "|" & player position & "|" & ${dur}
if player state is paused then return "paused|" & name of current track & "|" & artist of current track${art} & "|" & player position & "|" & ${dur}
end tell
end if
return ""`;
    execFile('osascript', ['-e', script], { timeout: 4000 }, (err, out) => {
      if (!err && out.trim()) {
        const [state, title, artist, art2, pos, d] = out.trim().split('|');
        found.push({ app: name, state, title, artist, art: art2 || '', pos: parseFloat(pos) || 0, dur: parseFloat(d) || 0 });
      }
      if (--pending === 0) { found.sort((a, b) => (a.state === 'playing' ? 0 : 1) - (b.state === 'playing' ? 0 : 1)); asMedia = found[0] || null; emitMedia(); }
    });
  });
  if (!pending) { asMedia = null; emitMedia(); }
}
function readStart() {
  try { const d = JSON.parse(fs.readFileSync(MEDIA_F, 'utf8')); if (Date.now() - d.ts > 3500) return null; return d; } catch (e) { return null; }
}
function emitMedia() {
  const y = readStart();
  if (y && y.title && (!asMedia || asMedia.state !== 'playing' || y.state === 'playing')) {
    send('media', { app: 'Start', state: y.state || 'paused', title: y.title, artist: y.artist || '', art: y.art || '', pos: y.pos || 0, dur: y.dur || 0 });
  } else if (safariMedia && (!asMedia || asMedia.state !== 'playing')) send('media', safariMedia);
  else if (webAppMedia && (!asMedia || asMedia.state !== 'playing')) send('media', webAppMedia);
  else send('media', asMedia);
}
ipcMain.on('h-media', (e, c) => {
  if (!['prev', 'next', 'toggle'].includes(c)) return;
  if (webAppMedia && !safariMedia && (!asMedia || asMedia.state !== 'playing')) return;
  const y = readStart();
  const useStart = y && y.title && (!asMedia || asMedia.state !== 'playing' || y.state === 'playing');
  if (useStart) { try { fs.writeFileSync(CMD_F, JSON.stringify({ cmd: c === 'toggle' ? 'playpause' : c === 'prev' ? 'previous' : 'next', ts: Date.now() })); } catch (e2) {} return; }
  if (safariMedia && (!asMedia || asMedia.state !== 'playing')) { safari.control(c === 'toggle' ? 'playpause' : c, safariMedia, () => setTimeout(pollSafari, 150)); return; }
  if (!asMedia) return;
  const verb = c === 'toggle' ? 'playpause' : c === 'prev' ? 'previous track' : 'next track';
  execFile('osascript', ['-e', `tell application "${asMedia.app}" to ${verb}`], () => setTimeout(pollMedia, 250));
});

/* ---- weather (Open-Meteo, location saved by the Island app) ---- */
async function pollWeather() {
  try {
    const loc = JSON.parse(fs.readFileSync(LOC_F, 'utf8'));
    const f = /^en-US/i.test(app.getLocale()) ? 'fahrenheit' : 'celsius';
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min&temperature_unit=${f}&timezone=auto&forecast_days=1`;
    const j = await (await fetch(u)).json();
    send('weather', { temp: Math.round(j.current.temperature_2m), code: j.current.weather_code, day: !!j.current.is_day, hi: Math.round(j.daily.temperature_2m_max[0]), lo: Math.round(j.daily.temperature_2m_min[0]), city: loc.city || '' });
  } catch (e) {}
}

/* ---- actions ---- */
let isDockUp = true;
setInterval(() => execFile('pgrep', ['-x', 'GlassDock'], (err) => { isDockUp = !err; }), 5000);
ipcMain.on('h-seek', (e, secs) => {
  secs = Number(secs); if (!isFinite(secs) || secs < 0) return;
  if (safariMedia && (!asMedia || asMedia.state !== 'playing')) { safari.control('seek:' + secs, safariMedia, () => setTimeout(pollSafari, 150)); return; }
  if (!asMedia) return;
  execFile('osascript', ['-e', `tell application "${asMedia.app}" to set player position to ${secs}`], () => setTimeout(pollMedia, 250));
});
ipcMain.on('h-launch', (e, t) => {
  if (t && t.url && /^https?:\/\//.test(t.url)) shell.openExternal(t.url);
  else if (t && t.app && APPS[t.app]) execFile('open', [APPS[t.app].p]);
  else if (t && t.search) { try { fs.writeFileSync(path.join(os.homedir(), '.glass-search'), String(Date.now())); } catch (e2) {} if (!isDockUp) execFile('open', ['-a', 'GlassDock']); }
  else if (t && t.player) {
    const m = (safariMedia && (!asMedia || asMedia.state !== 'playing')) ? safariMedia : (webAppMedia && (!asMedia || asMedia.state !== 'playing')) ? webAppMedia : asMedia;
    execFile('open', ['-a', m && m.app ? m.app : 'Music']);
  }
});
ipcMain.on('h-mock-open', (e, p) => { if (typeof p === 'string' && p.startsWith(MOCK_DIR)) shell.openPath(p); });
ipcMain.on('h-ignore', (e, v) => { if (win && !win.isDestroyed()) win.setIgnoreMouseEvents(!!v, { forward: true }); });
const favCache = {};
ipcMain.handle('h-fav', async (e, u) => {
  try {
    const o = new URL(u); if (o.protocol !== 'https:') return '';
    if (favCache[o.host] !== undefined) return favCache[o.host];
    for (const p of ['/apple-touch-icon.png', '/favicon.ico']) {
      try {
        const r = await fetch(o.origin + p, { signal: AbortSignal.timeout(5000) });
        if (!r.ok) continue;
        const ct = r.headers.get('content-type') || 'image/png';
        if (!/image/.test(ct)) continue;
        const b = Buffer.from(await r.arrayBuffer());
        if (b.length > 400000) continue;
        return (favCache[o.host] = 'data:' + ct + ';base64,' + b.toString('base64'));
      } catch (e2) {}
    }
  } catch (e) {}
  return '';
});
ipcMain.on('h-raise', () => { if (win && !win.isDestroyed()) { app.focus({ steal: true }); win.show(); win.moveTop(); } });
ipcMain.on('h-mock-folder', () => { try { fs.mkdirSync(MOCK_DIR, { recursive: true }); } catch (e2) {} shell.openPath(MOCK_DIR); });
function addFiles(paths) {
  try { fs.mkdirSync(MOCK_DIR, { recursive: true }); } catch (e) {}
  (paths || []).forEach(p => {
    if (!/\.(png|jpe?g|webp|gif|mp4|m4v|mov|webm)$/i.test(p)) return;
    let dest = path.join(MOCK_DIR, path.basename(p)), n = 1;
    while (fs.existsSync(dest)) dest = path.join(MOCK_DIR, path.basename(p).replace(/(\.[^.]+)$/, ' ' + (++n) + '$1'));
    try { fs.copyFileSync(p, dest); } catch (e) {}
  });
  pushMockups(true);
}
ipcMain.on('h-mock-drop', (e, paths) => addFiles(paths));
ipcMain.on('h-mock-add', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Add mockups', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'mp4', 'm4v', 'mov', 'webm'] }] });
  if (!r.canceled) addFiles(r.filePaths);
});

async function createWin() {
  win = new BrowserWindow({
    width: Math.round(940 * (cfg.scale || 1.0)), height: Math.round(660 * (cfg.scale || 1.0)), show: false, enableLargerThanScreen: true, frame: false, transparent: true, hasShadow: false, resizable: false, backgroundColor: '#00000000',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: false }
  });
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false });
  win.setIgnoreMouseEvents(true, { forward: true });
  if (cfg.top) win.setAlwaysOnTop(true, 'floating');
  win.loadFile('index.html');
  win.webContents.on('did-finish-load', async () => {
    const icons = {};
    for (const k of Object.keys(APPS)) if (fs.existsSync(APPS[k].p)) icons[k] = await iconFor(APPS[k].p);
    send('init', { apps: APPS, icons, cfg: { sites: cfg.sites, tiles: cfg.tiles, pills: cfg.pills } });
    pushMockups(true); pollState(); pollRunning(); pollMedia(); pollWeather();
    win.show();
  });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => e.preventDefault());
}

function setScale(v) {
  cfg.scale = v;
  try { const o = JSON.parse(fs.readFileSync(CFG, 'utf8')); o.scale = v; fs.writeFileSync(CFG, JSON.stringify(o, null, 2)); } catch (e) {}
  const b = win.getBounds(), w = Math.round(940 * v), h = Math.round(660 * v);
  win.setBounds({ x: b.x + Math.round((b.width - w) / 2), y: b.y + Math.round((b.height - h) / 2), width: w, height: h });
}
let tray;
function trayIcon() {
  const w = 36, h = 36, buf = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const on = (x >= 5 && x < 31 && y >= 6 && y < 30) && !(x >= 15 && x < 17 && y >= 6 && y < 30) && !(y >= 17 && y < 19 && x >= 15) ? 1 : 0;
    const i = (y * w + x) * 4; buf[i] = 0; buf[i + 1] = 0; buf[i + 2] = 0; buf[i + 3] = on ? 255 : 0;
  }
  const img = nativeImage.createFromBitmap(buf, { width: w, height: h, scaleFactor: 2 }); img.setTemplateImage(true); return img;
}
function buildTray() {
  tray = new Tray(trayIcon()); tray.setToolTip('Home');
  const toggle = () => { if (win.isVisible()) win.hide(); else { win.show(); } };
  tray.on('click', toggle);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Show / hide Home', click: toggle },
    { label: 'Size', submenu: [["Small", 0.85], ["Medium", 1.0], ["Large", 1.2]].map(([n, v]) => ({ label: n, type: 'radio', checked: Math.abs((cfg.scale || 1.0) - v) < .01, click: () => setScale(v) })) },
    { label: 'Center on screen', click: () => win.center() },
    { label: 'Keep on top of other windows', type: 'checkbox', checked: !!cfg.top, click: i => { cfg.top = i.checked; win.setAlwaysOnTop(i.checked, 'floating'); try { const o = JSON.parse(fs.readFileSync(CFG, 'utf8')); o.top = i.checked; fs.writeFileSync(CFG, JSON.stringify(o, null, 2)); } catch (e) {} } },
    { label: 'Open mockups folder', click: () => shell.openPath(MOCK_DIR) },
    { label: 'Open at login', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin, click: i => app.setLoginItemSettings({ openAtLogin: i.checked }) },
    { type: 'separator' }, { label: 'Quit Home', click: () => app.quit() }
  ]));
}
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
app.whenReady().then(() => {
  createWin(); buildTray(); if (app.dock) app.dock.hide();
  app.setLoginItemSettings({ openAtLogin: true });
  setInterval(pollState, 1000); setInterval(pollRunning, 4000); setInterval(pollMedia, 2500); setInterval(pollSafari, 2500); pollSafari(); setInterval(pollWebApp, 2500); pollWebApp(); setTimeout(() => { try {   const { systemPreferences, desktopCapturer } = require('electron');   if (systemPreferences.getMediaAccessStatus('screen') !== 'granted') desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 1, height: 1 } }).catch(() => {}); } catch (e) {} }, 6000); setInterval(emitMedia, 700);
  setInterval(() => pushMockups(false), 3000); setInterval(pollWeather, 15 * 60 * 1000);
});
app.on('activate', () => { if (!win || win.isDestroyed()) createWin(); else win.show(); });
app.on('window-all-closed', () => { /* keep running like a Mac app; the Dock icon reopens it */ });
