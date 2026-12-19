const { app, BrowserWindow, screen, ipcMain, systemPreferences, clipboard, powerMonitor } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFile } = require('child_process');

// A Dynamic Island for the Mac: focus timer, charging, and a live note of what Claude is doing.
app.dock && app.dock.hide();

const HOME = os.homedir();
const STATE = path.join(HOME, '.island-state');      // Claude writes {"s":"working|needs|idle","t":"..."} here
const STOP = path.join(HOME, '.orb-stop');           // clicking Stop leaves this flag for Claude to find
let win;

function readState() {
  try {
    const st = fs.statSync(STATE);
    const d = JSON.parse(fs.readFileSync(STATE, 'utf8'));
    if (Date.now() - st.mtimeMs > 20 * 60 * 1000) return { s: 'idle', t: '' };   // stale: Claude is gone
    return { s: d.s || 'idle', t: d.t || '' };
  } catch (e) { return { s: 'idle', t: '' }; }
}

let lastAc = null, plugAt = 0;
function pollBattery() {
  execFile('pmset', ['-g', 'batt'], (err, out) => {
    if (err || !win || win.isDestroyed()) return;
    const pm = out.match(/(\d+)%/);
    if (!pm) return;                                   // desktop Mac with no battery
    const ac = /AC Power/.test(out);
    const pct = parseInt(pm[1], 10);
    const tm = out.match(/(\d+):(\d+) remaining/);
    const mins = tm ? parseInt(tm[1], 10) * 60 + parseInt(tm[2], 10) : null;
    const notCh = /not charging/.test(out);
    const full = ac && /charged/.test(out) && !/discharging/.test(out);
    if (lastAc === false && ac) plugAt = Date.now();
    lastAc = ac;
    // macOS says "not charging" for a few seconds after the cable goes in; call it charging straight away
    const charging = ac && !full && ((/charging|finishing charge/.test(out) && !notCh) || Date.now() - plugAt < 25000);
    win.webContents.send('battery', { pct, ac, charging, full, mins });
  });
}

/* ---- now playing: Spotify / Music via AppleScript, YouTube etc. via the Start app (~/.island-media) ---- */
const MEDIA_F = path.join(os.homedir(), '.island-media'), CMD_F = path.join(os.homedir(), '.island-cmd');
const APPS = [['Spotify', '/Applications/Spotify.app'], ['Music', '/System/Applications/Music.app']];
let asMedia = null, lastKey = 'x', artN = 0, musicArtFor = '', musicArt = '';
function pollMedia() {
  const found = [];
  let pending = 0;
  APPS.forEach(([name, p]) => {
    if (!fs.existsSync(p)) return;
    pending++;
    const art = name === 'Spotify' ? ' & "|" & artwork url of current track' : ' & "|"';
    const script = `if application "${name}" is running then
tell application "${name}"
if player state is playing then return "playing|" & name of current track & "|" & artist of current track${art}
if player state is paused then return "paused|" & name of current track & "|" & artist of current track${art}
end tell
end if
return ""`;
    execFile('osascript', ['-e', script], { timeout: 4000 }, (err, out) => {
      if (!err && out.trim()) {
        const [state, title, artist, artUrl] = out.trim().split('|');
        const o = { app: name, state, title, artist, art: artUrl || '' };
        if (name === 'Music') {
          const k = title + '|' + artist;
          if (k !== musicArtFor) { musicArtFor = k; musicArt = ''; fetchMusicArt(k); }
          o.art = musicArt;
        }
        found.push(o);
      }
      if (--pending === 0) {
        found.sort((a, b) => (a.state === 'playing' ? 0 : 1) - (b.state === 'playing' ? 0 : 1));
        asMedia = found[0] || null;
      }
    });
  });
}
function fetchMusicArt(k) {
  const f = path.join(os.tmpdir(), 'island-art-' + (++artN) + '.jpg');
  const script = `tell application "Music"
try
set d to raw data of artwork 1 of current track
set fh to open for access POSIX file "${f}" with write permission
set eof fh to 0
write d to fh
close access fh
return "ok"
end try
return ""
end tell`;
  execFile('osascript', ['-e', script], { timeout: 6000 }, (err, out) => { if (!err && out.trim() === 'ok' && musicArtFor === k) musicArt = 'file://' + f; });
}
function readStart() {
  try {
    const d = JSON.parse(fs.readFileSync(MEDIA_F, 'utf8'));
    if (Date.now() - d.ts > 3500) return null;
    return d;
  } catch (e) { return null; }
}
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
let curMedia = null;
function emitMedia() {
  if (!win || win.isDestroyed()) return;
  const st = readStart();
  let pick = asMedia;
  if (st && (!pick || st.state === 'playing' || pick.state !== 'playing')) pick = st;
  if (safariMedia && (!pick || pick.state !== 'playing')) pick = safariMedia;
  if (webAppMedia && (!pick || pick.state !== 'playing')) pick = webAppMedia;
  curMedia = pick;
  const base = pick ? { app: pick.app, state: pick.state, title: pick.title, artist: pick.artist, art: pick.art } : null;
  const key = JSON.stringify(base);
  if (key !== lastKey) { lastKey = key; win.webContents.send('media', base); }
  if (pick && pick.app === 'Start' && pick.levels) win.webContents.send('levels', pick.levels);
}
ipcMain.on('island-media', (e, cmd) => {
  if (!curMedia || !['prev', 'next', 'playpause'].includes(cmd)) return;
  if (curMedia.app === 'Start') { try { fs.writeFileSync(CMD_F, JSON.stringify({ cmd, ts: Date.now() })); } catch (e2) {} return; }
  if (curMedia.app === 'YouTube') return;
  if (curMedia.app === 'Safari') { safari.control(cmd, curMedia, () => setTimeout(pollSafari, 150)); return; }
  const verb = { prev: 'previous track', next: 'next track', playpause: 'playpause' }[cmd];
  execFile('osascript', ['-e', `tell application "${curMedia.app}" to ${verb}`], () => { setTimeout(pollMedia, 80); setTimeout(pollMedia, 500); });
});

/* ---- weather: Open-Meteo (no key). Location comes from your IP once, then is saved in ~/.island-loc.json (edit it to change city) ---- */
const LOC_F = path.join(os.homedir(), '.island-loc.json');
let lastWx = null;
async function getLoc() {
  try { const d = JSON.parse(fs.readFileSync(LOC_F, 'utf8')); if (isFinite(d.lat) && isFinite(d.lon)) return d; } catch (e) {}
  const r = await (await fetch('https://ipwho.is/')).json();
  if (!r || r.success === false || !isFinite(r.latitude)) throw new Error('no location');
  const d = { lat: r.latitude, lon: r.longitude, city: r.city || '' };
  try { fs.writeFileSync(LOC_F, JSON.stringify(d)); } catch (e) {}
  return d;
}
async function pollWeather() {
  try {
    const loc = await getLoc();
    const f = /^en-US/i.test(app.getLocale()) ? 'fahrenheit' : 'celsius';
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min&temperature_unit=${f}&timezone=auto&forecast_days=1`;
    const j = await (await fetch(u)).json();
    lastWx = { temp: Math.round(j.current.temperature_2m), code: j.current.weather_code, day: !!j.current.is_day, hi: Math.round(j.daily.temperature_2m_max[0]), lo: Math.round(j.daily.temperature_2m_min[0]), city: loc.city || '' };
    if (win && !win.isDestroyed()) win.webContents.send('weather', lastWx);
  } catch (e) {}
}

/* ---- clipboard history: text only, kept in memory only (never written to disk); skips anything a password manager marks as concealed ---- */
let clips = [], lastClip = null;
function pollClipboard() {
  if (!win || win.isDestroyed()) return;
  let t = '';
  try {
    const f = clipboard.availableFormats();
    if (f.some(x => /ConcealedType|TransientType/i.test(x))) return;
    t = clipboard.readText();
  } catch (e) { return; }
  if (lastClip === null) { lastClip = t; if (t.trim()) { clips = [t.slice(0, 2000)]; win.webContents.send('clips', clips); } return; }
  if (!t || !t.trim() || t === lastClip) return;
  lastClip = t;
  clips = [t.slice(0, 2000)].concat(clips.filter(x => x !== t.slice(0, 2000))).slice(0, 12);
  win.webContents.send('clips', clips);
  win.webContents.send('copied', t.slice(0, 60));
}
ipcMain.on('island-clip-copy', (e, i) => { const t = clips[i]; if (t == null) return; lastClip = t; clipboard.writeText(t); clips = [t].concat(clips.filter((x, j) => j !== i)); if (win && !win.isDestroyed()) win.webContents.send('clips', clips); });
ipcMain.on('island-clip-clear', () => { clips = []; lastClip = clipboard.readText(); if (win && !win.isDestroyed()) win.webContents.send('clips', clips); });

function create() {
  const W = 800, H = 270;
  const d = screen.getPrimaryDisplay();
  win = new BrowserWindow({
    width: W, height: H,
    x: Math.round(d.bounds.x + d.bounds.width / 2 - W / 2), y: d.bounds.y + 6 - 16,
    frame: false, transparent: true, hasShadow: false, resizable: false, focusable: false,
    skipTaskbar: true, enableLargerThanScreen: true, backgroundColor: '#00000000',
    webPreferences: { sandbox: true, contextIsolation: true, preload: path.join(__dirname, 'preload.js') }
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setIgnoreMouseEvents(true, { forward: true });     // only the island itself catches clicks
  win.setBounds({ x: Math.round(d.bounds.x + d.bounds.width / 2 - W / 2), y: d.bounds.y + 6 - 16, width: W, height: H });
  win.loadFile(path.join(__dirname, 'index.html'));
  setInterval(() => {            // the page gets no mouse events once the cursor leaves, so tell it where the cursor is
    if (!win || win.isDestroyed()) return;
    const p = screen.getCursorScreenPoint(), b = win.getBounds();
    win.webContents.send('cursor', { x: p.x - b.x, y: p.y - b.y });
  }, 80);
  win.webContents.on('did-finish-load', () => { win.webContents.send('claude', readState()); pollBattery(); if (lastWx) win.webContents.send('weather', lastWx); win.webContents.send('clips', clips); });
  setInterval(pollBattery, 1000);
  setInterval(pollWeather, 15 * 60 * 1000); pollWeather();
  setInterval(pollClipboard, 350);
  // unlock animation: when you unlock the Mac (password or Touch ID), and once after logging in
  powerMonitor.on('unlock-screen', () => { if (win && !win.isDestroyed()) win.webContents.send('unlock', 0); });
  if (os.uptime() < 600) setTimeout(() => { if (win && !win.isDestroyed()) win.webContents.send('unlock', 0); }, 2500);
  setInterval(pollMedia, 3000); pollMedia();
  setInterval(pollSafari, 2500); pollSafari();
  setInterval(pollWebApp, 2500); pollWebApp();
  setTimeout(() => {
  // ask for Screen Recording once so macOS lists this app (needed to read the YouTube window title)
  try {
    const { systemPreferences, desktopCapturer } = require('electron');
    if (systemPreferences.getMediaAccessStatus('screen') !== 'granted') desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 1, height: 1 } }).catch(() => {});
  } catch (e) {}
  }, 4000);
  // Spotify and Music announce every play/pause/track change: react the instant they do
  [['com.spotify.client.PlaybackStateChanged', 'Spotify'], ['com.apple.Music.playerInfo', 'Music'], ['com.apple.iTunes.playerInfo', 'Music']].forEach(([n, appName]) => {
    try {
      systemPreferences.subscribeNotification(n, (ev, ui) => {
        try {
          const st = ui && String(ui['Player State'] || '').toLowerCase();
          if (st === 'playing' || st === 'paused') asMedia = { app: appName, state: st, title: ui.Name || (asMedia && asMedia.title) || '', artist: ui.Artist || (asMedia && asMedia.artist) || '', art: (asMedia && asMedia.app === appName && asMedia.title === ui.Name) ? asMedia.art : '' };
          else if (st === 'stopped') asMedia = null;
        } catch (e) {}
        emitMedia(); setTimeout(pollMedia, 60);
      });
    } catch (e) {}
  }); setInterval(emitMedia, 60);
  fs.watchFile(STATE, { interval: 100 }, () => { if (!win.isDestroyed()) win.webContents.send('claude', readState()); });
  setInterval(() => { if (!win.isDestroyed()) win.webContents.send('claude', readState()); }, 30000);   // lets stale states expire
}

ipcMain.on('island-hover', (e, over) => { if (win && !win.isDestroyed()) win.setIgnoreMouseEvents(!over, { forward: true }); });
ipcMain.on('island-ding', () => execFile('afplay', ['/System/Library/Sounds/Glass.aiff'], () => {}));
ipcMain.on('island-stop', () => {
  try { fs.writeFileSync(STOP, new Date().toISOString() + '\n'); fs.writeFileSync(STATE, JSON.stringify({ s: 'idle', t: 'stopped' })); } catch (e) {}
});

app.whenReady().then(() => {
  app.setLoginItemSettings({ openAtLogin: true });
  create();
});
app.on('window-all-closed', () => app.quit());
