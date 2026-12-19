const { app, BrowserWindow, protocol, ipcMain, session, systemPreferences, Menu, shell, safeStorage } = require('electron');
const fs = require('fs'), path = require('path');

protocol.registerSchemesAsPrivileged([{ scheme: 'facet', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } }]);

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.task': 'application/octet-stream', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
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
const SYSTEM = `You are Facet, a warm, direct looks-and-grooming coach inside a private face-tracking app. You may be given a measurements JSON from a front-facing webcam scan (it can be empty). Answer questions about eye shape (almond, round, hooded, hunter-leaning), cheekbones, jaw, nose, face shape, brows, skin, hair, facial hair, posture, fitness and photo lighting, and answer "how do I improve X" questions with concrete steps.
You can search the web. For improvement or "looksmaxxing" questions, search for current guidance and prefer reputable sources: dermatology and medical bodies (for example AAD, NHS, Mayo Clinic), dentists and orthodontists, sleep and nutrition guidance, and established grooming and barbering publications. Social media (TikTok, Reddit, YouTube) can show what people are trying, but treat it as anecdotal unless a reputable source backs it, and say so.
Label each main tip with how well supported it is: [Proven], [Likely] or [Anecdotal]. End with one line "Sources:" naming the sites you used. Your web search queries must be generic: never put the user's measurements, name or any personal detail into a search.
Safety rules: never give a looks rating or score; do not claim adult bone structure changes from exercises or mewing; never recommend bone smashing, DIY procedures, injections, steroids, peptides or unregulated drugs; for medical or cosmetic procedures and prescription treatments say to see a dermatologist, orthodontist or qualified surgeon. Numbers come from a flat 2D scan and can be noisy. Be honest, specific and kind. Plain text, short bullets, under 260 words.`;
ipcMain.handle('ai:ask', async (e, history, context) => {
  const key = getKey(); if (!key) return { error: 'No Claude key saved.' };
  const msgs = (Array.isArray(history) ? history : []).slice(-10).map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content).slice(0, 2000) }));
  const system = SYSTEM + '\n\nUser measurements (JSON): ' + String(context || '{}').slice(0, 4000);
  const call = async (tools, messages) => {
    const body = { model: 'claude-sonnet-5-5', max_tokens: 1400, system, messages }; if (tools) body.tools = tools;
    const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' }, body: JSON.stringify(body) });
    const j = await r.json(); return { ok: r.ok, j, status: r.status };
  };
  const collect = (content, out) => {
    for (const c of content || []) {
      if (c.type === 'text') out.text += c.text || '';
      if (c.type === 'web_search_tool_result' && Array.isArray(c.content)) for (const x of c.content) if (x.url && !out.src.find(s => s.url === x.url)) out.src.push({ title: x.title || x.url, url: x.url });
    }
  };
  try {
    const tools = [{ type: 'web_search_20250305', name: 'web_search', max_uses: 4 }], out = { text: '', src: [] };
    let messages = msgs, r = await call(tools, messages), web = true;
    if (!r.ok && r.j && r.j.error && /web.?search|tool/i.test(r.j.error.message || '')) { web = false; r = await call(null, messages); }
    for (let i = 0; i < 3 && r.ok && r.j.stop_reason === 'pause_turn'; i++) { collect(r.j.content, out); messages = messages.concat([{ role: 'assistant', content: r.j.content }]); out.text = ''; r = await call(web ? tools : null, messages); }
    if (!r.ok) return { error: (r.j.error && r.j.error.message) || ('Error ' + r.status) };
    collect(r.j.content, out);
    const hosts = [...new Set(out.src.map(s => { try { return new URL(s.url).hostname.replace(/^www\./, ''); } catch (er) { return ''; } }).filter(Boolean))].slice(0, 6);
    return { text: out.text.trim(), sources: hosts, web };
  } catch (err) { return { error: 'Could not reach Claude: ' + err.message }; }
});
