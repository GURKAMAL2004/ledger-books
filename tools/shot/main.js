/* Loads the real renderer, fills it with the worked example, and saves a PNG
   of each view so the UI can actually be looked at.
   Run: npx electron tools/shot [light|dark]                                   */
const { app, BrowserWindow, ipcMain, nativeTheme } = require("electron");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..", "..");
const OUT = path.join(ROOT, "shots");
const THEME = (process.argv[2] === "dark" || process.argv[3] === "dark") ? "dark" : "light";

ipcMain.handle("book:loadAutosave", async () => ({ ok: false }));
ipcMain.handle("book:autosave", async () => ({ ok: true }));
ipcMain.handle("book:save", async () => ({ ok: false, canceled: true }));
ipcMain.handle("book:open", async () => ({ ok: false, canceled: true }));
ipcMain.handle("book:new", async () => ({ ok: true }));
ipcMain.handle("docs:pick", async () => []);
ipcMain.handle("file:exportCsv", async () => ({ ok: false, canceled: true }));
ipcMain.handle("app:confirmDiscard", async () => "discard");
ipcMain.handle("app:reallyClose", async () => {});
ipcMain.handle("app:info", async () => ({ version: "1.1.0", path: null }));

app.whenReady().then(async () => {
  nativeTheme.themeSource = THEME;
  fs.mkdirSync(OUT, { recursive: true });

  const win = new BrowserWindow({
    show: false,
    width: 1280,
    height: 860,
    webPreferences: {
      preload: path.join(ROOT, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  await win.loadFile(path.join(ROOT, "renderer", "index.html"));
  await new Promise((r) => setTimeout(r, 900)); // let fonts settle

  // Fill with the worked example and post it, so the views have content.
  await win.webContents.executeJavaScript(`(function(){
    document.querySelector("#drop-demo").click();
    book.documents.forEach(function(d, i){
      if (i === 0) return;                 // leave one as a draft, to show that state
      var e = draftFor(d);
      if (validateEntry(e) === null) { book.journal.push(e); d.journalId = e.id; d.status = "posted"; }
    });
    book.journal.push({ id:"je-cap", date:"2026-10-01", memo:"Opening capital", ref:"", lines:[
      { account:"1000", debit:50000000, credit:0 },
      { account:"3000", debit:0, credit:50000000 }
    ]});
    markDirty();
    return true;
  })()`);

  const views = ["overview", "documents", "journal", "reports", "accounts"];
  for (const v of views) {
    await win.webContents.executeJavaScript(`setView(${JSON.stringify(v)}); true;`);
    await new Promise((r) => setTimeout(r, 450));
    const img = await win.webContents.capturePage();
    const file = path.join(OUT, v + "-" + THEME + ".png");
    fs.writeFileSync(file, img.toPNG());
    console.log("saved " + file);
  }

  // the account dialog, which replaced window.prompt
  await win.webContents.executeJavaScript(`setView("accounts"); openAccountModal(); true;`);
  await new Promise((r) => setTimeout(r, 450));
  fs.writeFileSync(path.join(OUT, "account-dialog-" + THEME + ".png"),
    (await win.webContents.capturePage()).toPNG());
  console.log("saved account-dialog-" + THEME + ".png");

  app.exit(0);
});
