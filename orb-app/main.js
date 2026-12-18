const { app, BrowserWindow, screen } = require('electron');
const path = require('path');

// A small animated orb pinned to the top-right of the screen. Clicks pass straight through it.
app.dock && app.dock.hide();

app.whenReady().then(() => {
  const size = 110;
  const { workArea } = screen.getPrimaryDisplay();
  const win = new BrowserWindow({
    width: size, height: size,
    x: workArea.x + workArea.width - size - 18, y: workArea.y + 10,
    frame: false, transparent: true, hasShadow: false, resizable: false, focusable: false,
    skipTaskbar: true, backgroundColor: '#00000000',
    webPreferences: { sandbox: true, contextIsolation: true }
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setIgnoreMouseEvents(true);
  win.loadFile(path.join(__dirname, 'index.html'));
});

app.on('window-all-closed', () => app.quit());
