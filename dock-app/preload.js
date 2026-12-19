const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('dock', {
  hover: over => ipcRenderer.send('dock-hover', !!over),
  launch: id => ipcRenderer.send('dock-launch', id),
  itemMenu: id => ipcRenderer.send('dock-item-menu', id),
  menu: () => ipcRenderer.send('dock-menu'),
  on: (ch, fn) => ipcRenderer.on(ch, (e, d) => fn(d))
});
