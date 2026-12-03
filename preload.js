const { contextBridge, ipcRenderer, webUtils } = require('electron');
const on = (ch, cb) => ipcRenderer.on(ch, (_, d) => cb(d));
contextBridge.exposeInMainWorld('api', {
  onTrack: (cb) => on('track', cb),
  onPos: (cb) => on('pos', cb),
  onCfg: (cb) => on('cfg', cb),
  ready: () => ipcRenderer.send('ready'),
  act: (name, arg) => ipcRenderer.send('act', name, arg),
  pathOf: (f) => webUtils.getPathForFile(f)
});
