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
  setSettings: s => ipcRenderer.invoke('settings:set', s)
});
