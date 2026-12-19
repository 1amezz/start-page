const { app, BrowserWindow, screen, ipcMain } = require('electron');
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

/* ---- now playing (Music / Spotify), read and controlled with AppleScript ---- */
const APPS = [['Spotify', '/Applications/Spotify.app'], ['Music', '/System/Applications/Music.app']];
let mediaApp = null, lastMedia = 'x';
function pollMedia() {
  const found = [];
  let pending = 0;
  APPS.forEach(([name, p]) => {
    if (!fs.existsSync(p)) return;
    pending++;
    const script = `if application "${name}" is running then
tell application "${name}"
if player state is playing then return "playing|" & name of current track & "|" & artist of current track
if player state is paused then return "paused|" & name of current track & "|" & artist of current track
end tell
end if
return ""`;
    execFile('osascript', ['-e', script], { timeout: 4000 }, (err, out) => {
      if (!err && out.trim()) { const [state, title, artist] = out.trim().split('|'); found.push({ app: name, state, title, artist }); }
      if (--pending === 0) {
        found.sort((a, b) => (a.state === 'playing' ? 0 : 1) - (b.state === 'playing' ? 0 : 1));
        const cur = found[0] || null;
        mediaApp = cur && cur.app;
        const key = JSON.stringify(cur);
        if (key !== lastMedia && win && !win.isDestroyed()) { lastMedia = key; win.webContents.send('media', cur); }
      }
    });
  });
}
ipcMain.on('island-media', (e, cmd) => {
  if (!mediaApp) return;
  const verb = { prev: 'previous track', next: 'next track', playpause: 'playpause' }[cmd];
  if (!verb) return;
  execFile('osascript', ['-e', `tell application "${mediaApp}" to ${verb}`], () => setTimeout(pollMedia, 250));
});

function create() {
  const W = 460, H = 270;
  const d = screen.getPrimaryDisplay();
  win = new BrowserWindow({
    width: W, height: H,
    x: Math.round(d.bounds.x + d.bounds.width / 2 - W / 2), y: d.bounds.y + 6,
    frame: false, transparent: true, hasShadow: false, resizable: false, focusable: false,
    skipTaskbar: true, enableLargerThanScreen: true, backgroundColor: '#00000000',
    webPreferences: { sandbox: true, contextIsolation: true, preload: path.join(__dirname, 'preload.js') }
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setIgnoreMouseEvents(true, { forward: true });     // only the island itself catches clicks
  win.setBounds({ x: Math.round(d.bounds.x + d.bounds.width / 2 - W / 2), y: d.bounds.y + 6, width: W, height: H });
  win.loadFile(path.join(__dirname, 'index.html'));
  setInterval(() => {            // the page gets no mouse events once the cursor leaves, so tell it where the cursor is
    if (!win || win.isDestroyed()) return;
    const p = screen.getCursorScreenPoint(), b = win.getBounds();
    win.webContents.send('cursor', { x: p.x - b.x, y: p.y - b.y });
  }, 80);
  win.webContents.on('did-finish-load', () => { win.webContents.send('claude', readState()); pollBattery(); });
  setInterval(pollBattery, 1000);
  setInterval(pollMedia, 2000); pollMedia();
  fs.watchFile(STATE, { interval: 400 }, () => { if (!win.isDestroyed()) win.webContents.send('claude', readState()); });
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
