const { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, shell } = require("electron");
const fs = require("fs");
const path = require("path");

app.setAppUserModelId("com.ledger.books");

let win = null;
/** Absolute path of the .ledger file currently open, or null for an unsaved book. */
let currentPath = null;

const AUTOSAVE = () => path.join(app.getPath("userData"), "autosave.ledger");

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    // Match the page's first paint so there is no flash of the wrong theme.
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#15171c" : "#eceef0",
    show: false,
    title: "LEDGER Books",
    // No `icon` here: build/ is not packaged, and on Windows the icon
    // electron-builder embeds into the .exe is the one that is used.
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  win.loadFile(path.join(__dirname, "renderer", "index.html"));
  win.once("ready-to-show", () => win.show());

  // External links open in the real browser, never in the app frame.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });

  win.on("close", (e) => {
    if (win && !win.__forceClose) {
      e.preventDefault();
      win.webContents.send("app:before-close");
    }
  });

  buildMenu();
}

function setTitle() {
  if (!win) return;
  const name = currentPath ? path.basename(currentPath) : "Untitled book";
  win.setTitle(name + " — LEDGER Books");
}

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function buildMenu() {
  const template = [
    {
      label: "File",
      submenu: [
        { label: "New book", accelerator: "CmdOrCtrl+N", click: () => send("menu:new") },
        { label: "Open book…", accelerator: "CmdOrCtrl+O", click: () => send("menu:open") },
        { type: "separator" },
        { label: "Save", accelerator: "CmdOrCtrl+S", click: () => send("menu:save") },
        { label: "Save as…", accelerator: "CmdOrCtrl+Shift+S", click: () => send("menu:saveAs") },
        { type: "separator" },
        { label: "Import documents…", accelerator: "CmdOrCtrl+I", click: () => send("menu:import") },
        { label: "Export reports as CSV…", accelerator: "CmdOrCtrl+E", click: () => send("menu:export") },
        { type: "separator" },
        { role: "quit", label: "Exit" }
      ]
    },
    {
      label: "Edit",
      submenu: [
        { role: "undo" }, { role: "redo" }, { type: "separator" },
        { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }
      ]
    },
    {
      label: "View",
      submenu: [
        { label: "Overview", accelerator: "CmdOrCtrl+1", click: () => send("menu:view", "overview") },
        { label: "Documents", accelerator: "CmdOrCtrl+2", click: () => send("menu:view", "documents") },
        { label: "Journal", accelerator: "CmdOrCtrl+3", click: () => send("menu:view", "journal") },
        { label: "Ledger", accelerator: "CmdOrCtrl+4", click: () => send("menu:view", "ledger") },
        { label: "Reports", accelerator: "CmdOrCtrl+5", click: () => send("menu:view", "reports") },
        { label: "Chart of accounts", accelerator: "CmdOrCtrl+6", click: () => send("menu:view", "accounts") },
        { type: "separator" },
        { role: "reload" }, { role: "toggleDevTools" }, { type: "separator" },
        { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }, { type: "separator" },
        { role: "togglefullscreen" }
      ]
    },
    {
      label: "Help",
      submenu: [
        {
          label: "About LEDGER Books",
          click: () => {
            dialog.showMessageBox(win, {
              type: "info",
              title: "About LEDGER Books",
              message: "LEDGER Books " + app.getVersion(),
              detail:
                "Double-entry bookkeeping that reads your invoices and drafts the journal entries.\n\n" +
                "Every entry must balance before it posts. Your books are a plain .ledger file on " +
                "your own disk — nothing is uploaded, and the app works with no internet connection.\n\n" +
                "This is bookkeeping software, not a licensed accountant. Have a professional review " +
                "anything that goes to a tax authority."
            });
          }
        }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/* ------------------------------------------------------------------ IPC */

ipcMain.handle("book:save", async (_e, { json, saveAs }) => {
  let target = currentPath;
  if (saveAs || !target) {
    const res = await dialog.showSaveDialog(win, {
      title: "Save book",
      defaultPath: target || path.join(app.getPath("documents"), "My books.ledger"),
      filters: [{ name: "LEDGER book", extensions: ["ledger"] }]
    });
    if (res.canceled || !res.filePath) return { ok: false, canceled: true };
    target = res.filePath;
  }
  try {
    fs.writeFileSync(target, json, "utf8");
    currentPath = target;
    setTitle();
    return { ok: true, path: target };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle("book:open", async () => {
  const res = await dialog.showOpenDialog(win, {
    title: "Open book",
    properties: ["openFile"],
    filters: [{ name: "LEDGER book", extensions: ["ledger", "json"] }]
  });
  if (res.canceled || !res.filePaths.length) return { ok: false, canceled: true };
  try {
    const json = fs.readFileSync(res.filePaths[0], "utf8");
    currentPath = res.filePaths[0];
    setTitle();
    return { ok: true, json, path: currentPath };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle("book:new", async () => {
  currentPath = null;
  setTitle();
  return { ok: true };
});

ipcMain.handle("book:autosave", async (_e, json) => {
  try {
    fs.writeFileSync(AUTOSAVE(), json, "utf8");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle("book:loadAutosave", async () => {
  try {
    if (!fs.existsSync(AUTOSAVE())) return { ok: false };
    return { ok: true, json: fs.readFileSync(AUTOSAVE(), "utf8") };
  } catch {
    return { ok: false };
  }
});

ipcMain.handle("docs:pick", async () => {
  const res = await dialog.showOpenDialog(win, {
    title: "Import documents",
    properties: ["openFile", "multiSelections"],
    filters: [
      { name: "Documents", extensions: ["pdf", "csv", "txt", "md"] },
      { name: "All files", extensions: ["*"] }
    ]
  });
  if (res.canceled) return [];
  return res.filePaths.map((p) => {
    try {
      return { name: path.basename(p), path: p, data: fs.readFileSync(p).buffer };
    } catch {
      return { name: path.basename(p), path: p, data: null };
    }
  });
});

ipcMain.handle("file:exportCsv", async (_e, { filename, content }) => {
  const res = await dialog.showSaveDialog(win, {
    title: "Export CSV",
    defaultPath: path.join(app.getPath("documents"), filename),
    filters: [{ name: "CSV", extensions: ["csv"] }]
  });
  if (res.canceled || !res.filePath) return { ok: false, canceled: true };
  try {
    // BOM so Excel opens UTF-8 correctly
    fs.writeFileSync(res.filePath, "﻿" + content, "utf8");
    return { ok: true, path: res.filePath };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle("app:confirmDiscard", async (_e, message) => {
  const res = await dialog.showMessageBox(win, {
    type: "warning",
    buttons: ["Save", "Discard", "Cancel"],
    defaultId: 0,
    cancelId: 2,
    title: "Unsaved changes",
    message: message || "This book has unsaved changes."
  });
  return ["save", "discard", "cancel"][res.response];
});

ipcMain.handle("app:reallyClose", async () => {
  if (win) {
    win.__forceClose = true;
    win.close();
  }
});

ipcMain.handle("app:info", async () => ({
  version: app.getVersion(),
  path: currentPath
}));

/* ------------------------------------------------------------------ lifecycle */

app.whenReady().then(() => {
  createWindow();
  setTitle();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
