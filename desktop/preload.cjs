const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('workbenchDesktop', {
  getUpdateState: () => ipcRenderer.invoke('workbench:update-state'),
  checkForUpdates: () => ipcRenderer.invoke('workbench:check-update'),
  installUpdate: () => ipcRenderer.invoke('workbench:install-update'),
  onUpdateStatus: (listener) => {
    const handler = (_event, state) => listener(state);
    ipcRenderer.on('workbench:update-status', handler);
    return () => ipcRenderer.removeListener('workbench:update-status', handler);
  },
});
