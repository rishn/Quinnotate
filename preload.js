const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  chooseOpenPath: (mode) => ipcRenderer.invoke('choose-open-path', mode),
  listImagesIn: (path) => ipcRenderer.invoke('list-images-in', path),
  readAnnotation: (imgPath) => ipcRenderer.invoke('read-annotation', imgPath),
  writeAnnotation: (imgPath, content) => ipcRenderer.invoke('write-annotation', imgPath, content),
  exportDataset: (args) => ipcRenderer.invoke('export-dataset', args),
  saveDataYaml: (outDir, classes) => ipcRenderer.invoke('save-data-yaml', outDir, classes),
  loadDataYaml: (startPath) => ipcRenderer.invoke('load-data-yaml', startPath),
  getConfig: () => ipcRenderer.invoke('get-config')
});
