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
      var views = ["overview","documents","journal","ledger","reports","accounts"];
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

      // the overview dashboard
      setView("overview");
      r.kpiTiles = document.querySelectorAll(".kpi").length;
      r.overviewPanels = document.querySelectorAll(".panel").length;

      // adding an account through the dialog that replaced window.prompt
      openAccountModal();
      r.acctModalOpen = document.querySelector("#acct-modal").hidden === false;
      r.suggestedCode = document.querySelector("#acct-code").value;
      document.querySelector("#acct-code").value = "6750";
      document.querySelector("#acct-name").value = "Travel and conveyance";
      saveAccount();
      r.acctAdded = !!accountByCode("6750");
      r.acctModalClosed = document.querySelector("#acct-modal").hidden === true;

      // a duplicate code must be refused, not silently accepted
      openAccountModal();
      document.querySelector("#acct-code").value = "6750";
      document.querySelector("#acct-name").value = "Duplicate";
      saveAccount();
      r.duplicateRefused = document.querySelector("#acct-modal").hidden === false;
      closeAccountModal();

      r.stillBalanced = trialBalance(null).balanced && balanceSheet(null).difference === 0;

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
  console.log("  overview KPI tiles     " + result.kpiTiles);
  console.log("  overview panels        " + result.overviewPanels);
  console.log("  account dialog opens   " + result.acctModalOpen + " (suggested " + result.suggestedCode + ")");
  console.log("  account added          " + result.acctAdded);
  console.log("  duplicate code refused " + result.duplicateRefused);
  console.log("  books still balance    " + result.stillBalanced);
  if (result.error) problems.push("page threw: " + result.error + "\n" + result.stack);
  if (result.kpiTiles !== 4) problems.push("expected 4 KPI tiles, got " + result.kpiTiles);
  if (result.overviewPanels !== 2) problems.push("expected 2 overview panels, got " + result.overviewPanels);
  if (!result.acctModalOpen) problems.push("account dialog did not open");
  if (!result.acctAdded) problems.push("account was not added through the dialog");
  if (!result.acctModalClosed) problems.push("account dialog stayed open after a valid save");
  if (!result.duplicateRefused) problems.push("a duplicate account code was accepted");
  if (!result.stillBalanced) problems.push("books stopped balancing after UI interaction");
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
