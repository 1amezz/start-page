const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('startNative', { setIgnore: v => ipcRenderer.send('start-ignore', !!v), minimize: () => ipcRenderer.send('start-minimize'), dragBegin: () => ipcRenderer.send('start-drag-begin'), dragMove: (dx, dy) => ipcRenderer.send('start-drag-move', dx, dy) });
