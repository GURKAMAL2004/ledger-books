/* Boots the real renderer in a hidden window with the real preload,
   captures any console error or uncaught exception, then exits.
   Run with: npx electron tools/smoke-main.js                       */
const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("path");

const ROOT = path.join(__dirname, "..", "..");
const problems = [];

/* Minimal stand-ins so the preload's invokes resolve like they do in the app. */
ipcMain.handle("book:loadAutosave", async () => ({ ok: false }));
ipcMain.handle("book:autosave", async () => ({ ok: true }));
ipcMain.handle("book:save", async () => ({ ok: false, canceled: true }));
ipcMain.handle("book:open", async () => ({ ok: false, canceled: true }));
ipcMain.handle("book:new", async () => ({ ok: true }));
ipcMain.handle("docs:pick", async () => []);
ipcMain.handle("file:exportCsv", async () => ({ ok: false, canceled: true }));
ipcMain.handle("app:confirmDiscard", async () => "discard");
ipcMain.handle("app:reallyClose", async () => {});
ipcMain.handle("app:info", async () => ({ version: "test", path: null }));

app.whenReady().then(async () => {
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

  win.webContents.on("console-message", (_e, level, message, line, source) => {
    // level 3 === error
    if (level >= 2) problems.push("console[" + level + "] " + message + " (" + source + ":" + line + ")");
  });
  win.webContents.on("render-process-gone", (_e, d) => problems.push("renderer gone: " + d.reason));
  win.webContents.on("preload-error", (_e, p, err) => problems.push("preload error: " + err.message));
  win.webContents.on("did-fail-load", (_e, code, desc) => problems.push("load failed: " + desc));

  await win.loadFile(path.join(ROOT, "renderer", "index.html"));

  // Exercise the engine through the live page, the way a user would.
  const result = await win.webContents.executeJavaScript(`(function(){
    try {
      var r = {};
      r.pdfjs = !!window.pdfjsLib;
      r.bridge = !!window.ledger;

      // click through every view
      var views = ["documents","journal","ledger","reports","accounts"];
      views.forEach(function(v){ setView(v); });
      r.viewsOk = true;

      // load the worked example, then post everything
      document.querySelector("#drop-demo").click();
      r.docs = book.documents.length;

      book.documents.forEach(function(d){
        var e = draftFor(d);
        if (validateEntry(e) === null) { book.journal.push(e); d.journalId = e.id; d.status = "posted"; }
      });
      r.entries = book.journal.length;

      var tb = trialBalance(null);
      r.trialBalanced = tb.balanced;
      var bs = balanceSheet(null);
      r.sheetDifference = bs.difference;

      setView("reports");
      setView("journal");
      setView("ledger");
      r.rendered = true;

      // open and close the entry editor
      openEntry(null);
      r.modalOpen = document.querySelector("#modal").hidden === false;
      closeEntry();

      return r;
    } catch (err) {
      return { error: err && err.message, stack: err && err.stack };
    }
  })()`);

  console.log("\nRenderer smoke test");
  console.log("  pdf.js loaded          " + result.pdfjs);
  console.log("  preload bridge present " + result.bridge);
  console.log("  demo documents read    " + result.docs);
  console.log("  entries posted         " + result.entries);
  console.log("  trial balance balances " + result.trialBalanced);
  console.log("  balance sheet diff     " + result.sheetDifference);
  console.log("  all views rendered     " + result.rendered);
  console.log("  entry editor opens     " + result.modalOpen);
  if (result.error) problems.push("page threw: " + result.error + "\n" + result.stack);
  if (result.trialBalanced === false) problems.push("trial balance did not balance in the live page");
  if (result.sheetDifference !== 0) problems.push("balance sheet out by " + result.sheetDifference);
  if (result.docs !== 3) problems.push("expected 3 demo documents, got " + result.docs);
  if (result.entries !== 3) problems.push("expected 3 posted entries, got " + result.entries);
  if (!result.pdfjs) problems.push("pdf.js did not load from vendor/");

  if (problems.length) {
    console.log("\nPROBLEMS:");
    problems.forEach((p) => console.log("  - " + p));
  } else {
    console.log("\nNo errors. Renderer boots and the books balance in the live page.");
  }

  app.exit(problems.length ? 1 : 0);
});
