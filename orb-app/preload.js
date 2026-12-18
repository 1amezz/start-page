const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('orb', {
  stop: () => ipcRenderer.send('orb-stop'),
  hover: over => ipcRenderer.send('orb-hover', !!over)
});
