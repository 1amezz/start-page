const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('startNative', { setIgnore: v => ipcRenderer.send('start-ignore', !!v) });
