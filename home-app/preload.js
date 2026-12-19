const { contextBridge, ipcRenderer, webUtils } = require('electron');
contextBridge.exposeInMainWorld('home', {
  ignore: v => ipcRenderer.send('h-ignore', !!v),
  raise: () => ipcRenderer.send('h-raise'),
  fav: u => ipcRenderer.invoke('h-fav', u),
  launch: t => ipcRenderer.send('h-launch', t),
  seek: s => ipcRenderer.send('h-seek', s),
  media: c => ipcRenderer.send('h-media', c),
  mockOpen: p => ipcRenderer.send('h-mock-open', p),
  mockAdd: () => ipcRenderer.send('h-mock-add'),
  mockFolder: () => ipcRenderer.send('h-mock-folder'),
  mockDrop: files => ipcRenderer.send('h-mock-drop', Array.from(files).map(f => webUtils.getPathForFile(f)).filter(Boolean)),
  on: (ch, fn) => ipcRenderer.on(ch, (e, d) => fn(d))
});
