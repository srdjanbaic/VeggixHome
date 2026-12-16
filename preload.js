const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('veggix', {
  audioDebugLog: data => ipcRenderer.send('audio:debug-log', data),
  openMedia: () => ipcRenderer.invoke('media:open'),
  saveProject: data => ipcRenderer.invoke('project:save', data),
  openProject: () => ipcRenderer.invoke('project:open'),
  probeMedia: filePath => ipcRenderer.invoke('media:probe', filePath),
  renderProject: options => ipcRenderer.invoke('render:start', options),
  chooseRenderPath: name => ipcRenderer.invoke('render:choose-path', name),
  cancelRender: () => ipcRenderer.invoke('render:cancel'),
  onRenderProgress: callback => ipcRenderer.on('render:progress', (_event, data) => callback(data))
});
