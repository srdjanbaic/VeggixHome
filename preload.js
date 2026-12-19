const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('veggix', {
  log: (level, message) => ipcRenderer.send('log:write', { level, message }),
  openLogFolder: () => ipcRenderer.invoke('log:open-folder'),
  audioDebugLog: data => ipcRenderer.send('audio:debug-log', data),
  openMedia: () => ipcRenderer.invoke('media:open'),
  saveProject: data => ipcRenderer.invoke('project:save', data),
  openProject: () => ipcRenderer.invoke('project:open'),
  probeMedia: filePath => ipcRenderer.invoke('media:probe', filePath),
  getThumbnail: (filePath, kind) => ipcRenderer.invoke('media:thumbnail', filePath, kind),
  createProxy: filePath => ipcRenderer.invoke('media:proxy', filePath),
  cacheStats: () => ipcRenderer.invoke('cache:stats'),
  clearCache: () => ipcRenderer.invoke('cache:clear'),
  getAudioWaveform: filePath => ipcRenderer.invoke('media:waveform', filePath),
  renderProject: options => ipcRenderer.invoke('render:start', options),
  renderPreview: options => ipcRenderer.invoke('render:preview', options),
  onRenderPreviewProgress: callback => ipcRenderer.on('render:preview:progress', (_event, data) => callback(data)),
  chooseRenderPath: name => ipcRenderer.invoke('render:choose-path', name),
  cancelRender: () => ipcRenderer.invoke('render:cancel'),
  onRenderProgress: callback => ipcRenderer.on('render:progress', (_event, data) => callback(data))
});
