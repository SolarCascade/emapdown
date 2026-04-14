const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  selectDirectory: () => ipcRenderer.invoke('select-directory'),
  saveFile: (data) => ipcRenderer.invoke('save-file', data),
  getAppPath: () => ipcRenderer.invoke('get-app-path'),
  minimize: () => ipcRenderer.send('window-minimize'),
  maximize: () => ipcRenderer.send('window-maximize'),
  close: () => ipcRenderer.send('window-close'),
  toggleFullscreen: () => ipcRenderer.send('toggle-fullscreen'),
  platform: process.platform,
  isElectron: true,
  openPath: (path) => ipcRenderer.invoke('open-path', path),
  openDirectory: (path) => ipcRenderer.invoke('open-path', path),
  showItemInFolder: (path) => ipcRenderer.invoke('show-item-in-folder', path),
  getRuntimeInfo: () => ipcRenderer.invoke('get-runtime-info'),
  stitchTilesNative: (params) => ipcRenderer.invoke('stitch-tiles-native', params),
  downloadTileNative: (url, options) => ipcRenderer.invoke('download-tile-native', url, options),
  downloadAndSaveTile: (params) => ipcRenderer.invoke('download-and-save-tile', params),
  onStitchProgress: (callback) => ipcRenderer.on('stitch-progress', (event, data) => callback(data))
});
