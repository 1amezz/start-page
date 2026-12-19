const { app, BrowserWindow, protocol, ipcMain, session, systemPreferences, Menu, shell } = require('electron');
const fs = require('fs'), path = require('path');

protocol.registerSchemesAsPrivileged([{ scheme: 'facet', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } }]);

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.task': 'application/octet-stream', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
let DATA, SCANS, win;

function init() {
  DATA = app.getPath('userData'); SCANS = path.join(DATA, 'scans');
  fs.mkdirSync(SCANS, { recursive: true });
}
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return d; } };

function createWin() {
  win = new BrowserWindow({
    width: 1240, height: 780, minWidth: 900, minHeight: 600, backgroundColor: '#04100c',
    titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 18 }, title: 'Facet',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  win.loadURL('facet://app/index.html');
}

app.whenReady().then(() => {
  init();
  protocol.handle('facet', async req => {
    try {
      let p = decodeURIComponent(new URL(req.url).pathname); if (p === '/') p = '/index.html';
      const f = path.normalize(path.join(__dirname, p));
      if (!f.startsWith(__dirname)) return new Response('no', { status: 403 });
      const buf = fs.readFileSync(f);
      return new Response(buf, { headers: { 'content-type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream' } });
    } catch (e) { return new Response('not found', { status: 404 }); }
  });
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(perm === 'media'));
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Facet', submenu: [{ role: 'about' }, { type: 'separator' }, { label: 'Show my scan data in Finder', click: () => shell.openPath(DATA) }, { type: 'separator' }, { role: 'quit' }] },
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'View', submenu: [{ role: 'reload' }, { role: 'toggleDevTools' }, { role: 'togglefullscreen' }] },
    { label: 'Window', submenu: [{ role: 'minimize' }, { role: 'zoom' }, { role: 'close' }] }
  ]));
  createWin();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWin(); });
});
app.on('window-all-closed', () => app.quit());

/* ---- camera permission ---- */
ipcMain.handle('camera:ask', async () => {
  if (process.platform !== 'darwin') return true;
  const s = systemPreferences.getMediaAccessStatus('camera');
  if (s === 'granted') return true;
  if (s === 'not-determined') return await systemPreferences.askForMediaAccess('camera');
  return false;
});
ipcMain.on('camera:settings', () => shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Camera'));

/* ---- scans (everything stays in this Mac's app folder) ---- */
const idOk = id => /^[a-z0-9-]{6,40}$/i.test(String(id));
ipcMain.handle('scan:save', (e, scan, jpeg) => {
  const id = 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  scan.id = id;
  fs.writeFileSync(path.join(SCANS, id + '.json'), JSON.stringify(scan));
  if (jpeg) fs.writeFileSync(path.join(SCANS, id + '.jpg'), Buffer.from(String(jpeg).replace(/^data:image\/\w+;base64,/, ''), 'base64'));
  return id;
});
ipcMain.handle('scan:list', () => {
  return fs.readdirSync(SCANS).filter(f => f.endsWith('.json')).map(f => readJSON(path.join(SCANS, f), null)).filter(Boolean).sort((a, b) => a.ts - b.ts);
});
ipcMain.handle('scan:img', (e, id) => {
  if (!idOk(id)) return '';
  try { return 'data:image/jpeg;base64,' + fs.readFileSync(path.join(SCANS, id + '.jpg')).toString('base64'); } catch (er) { return ''; }
});
ipcMain.handle('scan:delete', (e, id) => {
  if (!idOk(id)) return false;
  for (const x of ['.json', '.jpg']) { try { fs.unlinkSync(path.join(SCANS, id + x)); } catch (er) {} }
  return true;
});
ipcMain.handle('scan:wipe', () => { for (const f of fs.readdirSync(SCANS)) { try { fs.unlinkSync(path.join(SCANS, f)); } catch (e) {} } return true; });
ipcMain.handle('settings:get', () => readJSON(path.join(DATA, 'settings.json'), {}));
ipcMain.handle('settings:set', (e, s) => { fs.writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify(s)); return true; });
