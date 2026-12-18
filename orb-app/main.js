const { app, BrowserWindow, screen, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

// A small animated orb pinned to the top-right of the screen. Clicks pass straight through it.
app.dock && app.dock.hide();

app.whenReady().then(() => {
  const size = 116;
  const { workArea } = screen.getPrimaryDisplay();
  const win = new BrowserWindow({
    width: size, height: size,
    x: workArea.x + workArea.width - size + 4, y: workArea.y - 8,
    frame: false, transparent: true, hasShadow: false, resizable: false, focusable: false,
    skipTaskbar: true, backgroundColor: '#00000000',
    webPreferences: { sandbox: true, contextIsolation: true, preload: path.join(__dirname, 'preload.js') }
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setIgnoreMouseEvents(true, { forward: true });      // only the orb itself catches clicks
  ipcMain.on('orb-hover', (e, over) => { if (!win.isDestroyed()) win.setIgnoreMouseEvents(!over, { forward: true }); });
  // Clicking the orb asks Claude to stop: it leaves a flag file that Claude checks before every action on this Mac.
  ipcMain.on('orb-stop', () => {
    try { fs.writeFileSync(path.join(os.homedir(), '.orb-stop'), new Date().toISOString() + '\n'); } catch (e) {}
    setTimeout(() => app.quit(), 1600);
  });
  win.loadFile(path.join(__dirname, 'index.html'));
});

app.on('window-all-closed', () => app.quit());
