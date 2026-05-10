const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  closeApp: () => ipcRenderer.send('close-app'),
  minimizeApp: () => ipcRenderer.send('minimize-app'),
  setAlwaysOnTop: (value) => ipcRenderer.send('set-always-on-top', value),
  showNotification: (title, body) => ipcRenderer.send('show-notification', { title, body }),
});
