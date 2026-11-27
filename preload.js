// Safe bridge between the page (index.html) and the main process.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tornawind', {
  // Ask where to save; resolves to a file path or null if the user cancelled.
  pickSavePath: (name, ext) => ipcRenderer.invoke('tw:pick-save-path', { name, ext }),
  // Render report HTML to a vector PDF with Chromium's native printer and write it to `path`.
  savePdf: (opts) => ipcRenderer.invoke('tw:save-pdf', opts),
  // Save a small file (docx / html / csv). `data` is a string or an ArrayBuffer.
  saveFile: (name, data) => ipcRenderer.invoke('tw:save-file', { name, data })
});
