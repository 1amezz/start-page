const { app, BrowserWindow, protocol, ipcMain, session, systemPreferences, Menu, shell, safeStorage } = require('electron');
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

/* ---- optional Claude mode: your own API key, stored encrypted on this Mac; only measurements + your question are sent, never photos ---- */
const KEYF = () => path.join(DATA, 'claude.key');
const getKey = () => { try { const b = fs.readFileSync(KEYF()); return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(b) : ''; } catch (e) { return ''; } };
ipcMain.handle('ai:haskey', () => !!getKey());
ipcMain.handle('ai:setkey', (e, k) => { k = String(k || '').trim(); if (!k) { try { fs.unlinkSync(KEYF()); } catch (er) {} return false; } if (!safeStorage.isEncryptionAvailable()) return false; fs.writeFileSync(KEYF(), safeStorage.encryptString(k)); return true; });
const SYSTEM = `You are Facet, a warm, direct looks-and-grooming coach inside a private face-tracking app. You only know the measurements JSON provided (from a front-facing webcam scan). Answer questions about eye shape (almond, round, hooded, hunter-leaning), cheekbones, jaw, nose, face shape, brows, skin and grooming. Be specific, concrete and honest. Rules: never give a looks rating or score; do not claim bone structure changes in adults and never recommend bone smashing, mewing as proven, DIY procedures, steroids, or unregulated drugs; for medical/cosmetic procedures say to consult a dermatologist, orthodontist or surgeon; note that numbers come from a flat 2D scan and can be noisy; keep answers under 180 words, plain text, short bullets when useful.`;
ipcMain.handle('ai:ask', async (e, history, context) => {
  const key = getKey(); if (!key) return { error: 'No Claude key saved.' };
  try {
    const msgs = (Array.isArray(history) ? history : []).slice(-10).map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content).slice(0, 2000) }));
    const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' }, body: JSON.stringify({ model: 'claude-sonnet-5-5', max_tokens: 600, system: SYSTEM + '\n\nUser measurements (JSON): ' + String(context || '{}').slice(0, 4000), messages: msgs }) });
    const j = await r.json();
    if (!r.ok) return { error: (j.error && j.error.message) || ('Error ' + r.status) };
    return { text: (j.content || []).map(c => c.text || '').join('') };
  } catch (err) { return { error: 'Could not reach Claude: ' + err.message }; }
});
