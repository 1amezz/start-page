const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('sq', {
  query: q => ipcRenderer.invoke('sq-query', q),
  open: r => ipcRenderer.send('sq-open', r),
  close: () => ipcRenderer.send('sq-close'),
  on: (ch, fn) => ipcRenderer.on(ch, (e, d) => fn(d))
});
