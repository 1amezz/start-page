const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('island', {
  hover: over => ipcRenderer.send('island-hover', !!over),
  stop: () => ipcRenderer.send('island-stop'),
  ding: () => ipcRenderer.send('island-ding'),
  on: (ch, fn) => ipcRenderer.on(ch, (e, d) => fn(d))
});
