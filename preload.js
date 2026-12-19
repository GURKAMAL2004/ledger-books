const { contextBridge, ipcRenderer } = require("electron");

/** The only surface the UI gets. No fs, no require, no node globals in the page. */
contextBridge.exposeInMainWorld("ledger", {
  saveBook: (json, saveAs) => ipcRenderer.invoke("book:save", { json, saveAs: !!saveAs }),
  openBook: () => ipcRenderer.invoke("book:open"),
  newBook: () => ipcRenderer.invoke("book:new"),
  autosave: (json) => ipcRenderer.invoke("book:autosave", json),
  loadAutosave: () => ipcRenderer.invoke("book:loadAutosave"),
  pickDocuments: () => ipcRenderer.invoke("docs:pick"),
  exportCsv: (filename, content) => ipcRenderer.invoke("file:exportCsv", { filename, content }),
  confirmDiscard: (message) => ipcRenderer.invoke("app:confirmDiscard", message),
  reallyClose: () => ipcRenderer.invoke("app:reallyClose"),
  info: () => ipcRenderer.invoke("app:info"),

  on: (channel, fn) => {
    const allowed = [
      "menu:new", "menu:open", "menu:save", "menu:saveAs",
      "menu:import", "menu:export", "menu:view", "app:before-close"
    ];
    if (allowed.indexOf(channel) === -1) return;
    ipcRenderer.on(channel, (_e, payload) => fn(payload));
  }
});
