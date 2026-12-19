// Flow: a live wallpaper. A full-screen window that sits at desktop level (behind icons and every app) and never takes clicks.
const { app, BrowserWindow, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

if (app.dock) app.dock.hide();
let win = null;
const CONF = path.join(os.homedir(), '.flow-wallpaper.json');   // {"text":"FOCUS"}  -> change the word, or "" for none

function readConf() {
  try { const c = JSON.parse(fs.readFileSync(CONF, 'utf8')); return { text: typeof c.text === 'string' ? c.text : 'FOCUS' }; } catch (e) { return { text: 'FOCUS' }; }
}

const PAD = 16;   // overscan: macOS rounds a window's corners, so extend past the screen edge so the old wallpaper can't peek through
function create() {
  const d = screen.getPrimaryDisplay();
  win = new BrowserWindow({
    x: d.bounds.x - PAD, y: d.bounds.y - PAD, width: d.bounds.width + PAD * 2, height: d.bounds.height + PAD * 2,
    frame: false, hasShadow: false, resizable: false, movable: false, focusable: false, skipTaskbar: true,
    enableLargerThanScreen: true, type: 'desktop', backgroundColor: '#16101c', show: false,
    webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false }
  });
  win.setIgnoreMouseEvents(true);
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false });
  win.loadFile(path.join(__dirname, 'index.html'), { query: { text: readConf().text } });
  win.once('ready-to-show', () => win.showInactive());
  const fit = () => { if (win && !win.isDestroyed()) { const b = screen.getPrimaryDisplay().bounds; win.setBounds({ x: b.x - PAD, y: b.y - PAD, width: b.width + PAD * 2, height: b.height + PAD * 2 }); } };
  screen.on('display-metrics-changed', fit); screen.on('display-added', fit); screen.on('display-removed', fit);
}

app.whenReady().then(() => {
  app.setLoginItemSettings({ openAtLogin: true });
  create();
});
app.on('window-all-closed', () => app.quit());
