const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('facet', {
  askCamera: () => ipcRenderer.invoke('camera:ask'),
  cameraSettings: () => ipcRenderer.send('camera:settings'),
  saveScan: (scan, jpeg) => ipcRenderer.invoke('scan:save', scan, jpeg),
  listScans: () => ipcRenderer.invoke('scan:list'),
  scanImg: id => ipcRenderer.invoke('scan:img', id),
  deleteScan: id => ipcRenderer.invoke('scan:delete', id),
  wipe: () => ipcRenderer.invoke('scan:wipe'),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  aiHasKey: () => ipcRenderer.invoke('ai:haskey'),
  aiSetKey: k => ipcRenderer.invoke('ai:setkey', k),
  aiAsk: (h, c) => ipcRenderer.invoke('ai:ask', h, c),
  setSettings: s => ipcRenderer.invoke('settings:set', s)
});
