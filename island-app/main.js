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
    const ac = /AC Power/.test(out);
    const m = out.match(/(\d+)%;\s*([a-zA-Z ]+?);\s*(?:(\d+):(\d+) remaining|\(no estimate\)|\(finishing charge\)|present)/);
    if (!m) return;                                    // desktop Mac with no battery
    const pct = parseInt(m[1], 10), word = m[2].trim();
    const mins = m[3] !== undefined ? parseInt(m[3], 10) * 60 + parseInt(m[4], 10) : null;
    if (lastAc === false && ac) plugAt = Date.now();
    lastAc = ac;
    const full = ac && /^charged/.test(word);
    // macOS says "not charging" for a few seconds after the cable goes in; call it charging straight away
    const charging = !full && ac && (/^charging|finishing/.test(word) || /finishing charge/.test(out) || Date.now() - plugAt < 25000);
    win.webContents.send('battery', { pct, ac, charging, full, mins });
  });
}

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
