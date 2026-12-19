/* ============================================================
   LEDGER Books — double-entry engine + UI
   All money is held as integer minor units (paise/cents).
   Nothing in this file ever does floating-point arithmetic on money.
   ============================================================ */

/* ------------------------------------------------------------------ money */
function parseMoney(s) {
  if (s == null) return 0;
  var t = String(s).replace(/[^0-9.\-]/g, "").trim();
  if (!t || t === "-" || t === ".") return 0;
  var neg = t.charAt(0) === "-";
  if (neg) t = t.slice(1);
  var parts = t.split(".");
  var whole = parts[0] || "0";
  var frac = (parts[1] || "").slice(0, 2);
  while (frac.length < 2) frac += "0";
  var v = parseInt(whole, 10) * 100 + parseInt(frac, 10);
  if (!isFinite(v)) return 0;
  return neg ? -v : v;
}

function fmt(cents, blankZero) {
  if (blankZero && !cents) return "";
  var neg = cents < 0;
  var a = Math.abs(cents);
  var s = (Math.floor(a / 100)).toLocaleString("en-US") + "." + String(a % 100).padStart(2, "0");
  return neg ? "(" + s + ")" : s;
}

var CURRENCY_SYMBOL = { INR: "₹", USD: "$", EUR: "€", GBP: "£", AUD: "$", CAD: "$" };
function sym() { return CURRENCY_SYMBOL[book.company.currency] || ""; }

/* ------------------------------------------------------------------ chart of accounts */
var DEFAULT_ACCOUNTS = [
  { code: "1000", name: "Cash at bank", type: "asset" },
  { code: "1010", name: "Petty cash", type: "asset" },
  { code: "1100", name: "Accounts receivable", type: "asset" },
  { code: "1200", name: "Inventory", type: "asset" },
  { code: "1300", name: "Input tax recoverable", type: "asset" },
  { code: "1400", name: "Prepaid expenses", type: "asset" },
  { code: "1500", name: "Equipment", type: "asset" },
  { code: "1510", name: "Accumulated depreciation", type: "asset" },

  { code: "2000", name: "Accounts payable", type: "liability" },
  { code: "2100", name: "Tax payable", type: "liability" },
  { code: "2200", name: "Accrued expenses", type: "liability" },
  { code: "2500", name: "Loans payable", type: "liability" },

  { code: "3000", name: "Owner's capital", type: "equity" },
  { code: "3100", name: "Owner's drawings", type: "equity" },
  { code: "3900", name: "Retained earnings brought forward", type: "equity" },

  { code: "4000", name: "Sales revenue", type: "income" },
  { code: "4100", name: "Other income", type: "income" },

  { code: "5000", name: "Cost of goods sold", type: "expense" },
  { code: "6000", name: "Salaries and wages", type: "expense" },
  { code: "6100", name: "Rent", type: "expense" },
  { code: "6200", name: "Utilities", type: "expense" },
  { code: "6300", name: "Professional fees", type: "expense" },
  { code: "6400", name: "Freight and delivery", type: "expense" },
  { code: "6500", name: "Software and subscriptions", type: "expense" },
  { code: "6600", name: "Depreciation", type: "expense" },
  { code: "6900", name: "Other expenses", type: "expense" }
];

var TYPE_ORDER = ["asset", "liability", "equity", "income", "expense"];
var TYPE_LABEL = { asset: "Assets", liability: "Liabilities", equity: "Equity", income: "Income", expense: "Expenses" };
/* Singulars are spelled out: stripping a trailing "s" turns Liabilities into "Liabilitie". */
var TYPE_ONE = { asset: "Asset", liability: "Liability", equity: "Equity", income: "Income", expense: "Expense" };
/** Debit-normal types carry a positive balance as a debit. */
function isDebitNormal(type) { return type === "asset" || type === "expense"; }

/* ------------------------------------------------------------------ dates
   Always built from LOCAL calendar parts. toISOString() would shift the date
   by a day in any timezone east or west of UTC, silently misdating entries. */
function ymd(d) {
  return d.getFullYear() + "-" +
    String(d.getMonth() + 1).padStart(2, "0") + "-" +
    String(d.getDate()).padStart(2, "0");
}
function today() { return ymd(new Date()); }

function newBook() {
  return {
    schema: 1,
    company: { name: "My Company", currency: "INR", fyEnd: "03-31" },
    accounts: DEFAULT_ACCOUNTS.map(function (a) { return { code: a.code, name: a.name, type: a.type }; }),
    journal: [],
    documents: [],
    meta: { created: new Date().toISOString(), modified: new Date().toISOString() }
  };
}

var book = newBook();
var dirty = false;
var view = "documents";
var editing = null;   // entry under edit in the modal
var nextId = 1;

function uid(prefix) { return prefix + "-" + Date.now().toString(36) + "-" + (nextId++); }

function markDirty() {
  dirty = true;
  book.meta.modified = new Date().toISOString();
  paintSaveState();
  scheduleAutosave();
}

var autosaveTimer = null;
function scheduleAutosave() {
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(function () {
    if (window.ledger) window.ledger.autosave(JSON.stringify(book));
  }, 1200);
}

/* ------------------------------------------------------------------ dom helpers */
function $(s) { return document.querySelector(s); }
function $$(s) { return Array.prototype.slice.call(document.querySelectorAll(s)); }

function el(tag, cls, text) {
  var e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function toast(msg) {
  var t = $("#toast");
  t.textContent = msg;
  t.classList.add("on");
  clearTimeout(toast._t);
  toast._t = setTimeout(function () { t.classList.remove("on"); }, 2400);
}

function accountByCode(code) {
  for (var i = 0; i < book.accounts.length; i++) if (book.accounts[i].code === code) return book.accounts[i];
  return null;
}
function accountLabel(code) {
  var a = accountByCode(code);
  return a ? a.code + " " + a.name : code + " (missing account)";
}

/* ============================================================
   ENGINE
   ============================================================ */

/** Totals for one entry. Returns minor units. */
function entryTotals(entry) {
  var d = 0, c = 0;
  entry.lines.forEach(function (l) { d += l.debit || 0; c += l.credit || 0; });
  return { debit: d, credit: c, balanced: d === c && d > 0 };
}

function validateEntry(entry) {
  if (!entry.date) return "Give the entry a date.";
  var used = entry.lines.filter(function (l) { return l.account && ((l.debit || 0) || (l.credit || 0)); });
  if (used.length < 2) return "An entry needs at least two lines with amounts.";
  for (var i = 0; i < used.length; i++) {
    if ((used[i].debit || 0) && (used[i].credit || 0)) return "A line is either a debit or a credit, never both.";
    if ((used[i].debit || 0) < 0 || (used[i].credit || 0) < 0) return "Amounts cannot be negative. Put it on the other side instead.";
    if (!accountByCode(used[i].account)) return "Line " + (i + 1) + " has no valid account.";
  }
  var t = entryTotals({ lines: used });
  if (t.debit !== t.credit) {
    return "Out of balance by " + sym() + fmt(Math.abs(t.debit - t.credit)) + ". Debits must equal credits.";
  }
  return null;
}

/** Every posting line, flattened and date-sorted. */
function postings(upToDate, fromDate) {
  var out = [];
  book.journal.forEach(function (e) {
    if (fromDate && e.date < fromDate) return;
    if (upToDate && e.date > upToDate) return;
    e.lines.forEach(function (l) {
      if (!l.account) return;
      if (!(l.debit || 0) && !(l.credit || 0)) return;
      out.push({ date: e.date, entryId: e.id, memo: e.memo, ref: e.ref, account: l.account, debit: l.debit || 0, credit: l.credit || 0 });
    });
  });
  out.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  return out;
}

/** Net movement per account in debit-positive terms. */
function balances(upToDate, fromDate) {
  var map = {};
  postings(upToDate, fromDate).forEach(function (p) {
    map[p.account] = (map[p.account] || 0) + p.debit - p.credit;
  });
  return map;
}

function trialBalance(upToDate) {
  var b = balances(upToDate);
  var rows = [], td = 0, tc = 0;
  book.accounts.forEach(function (a) {
    var net = b[a.code] || 0;
    if (!net) return;
    var dr = net > 0 ? net : 0;
    var cr = net < 0 ? -net : 0;
    td += dr; tc += cr;
    rows.push({ code: a.code, name: a.name, type: a.type, debit: dr, credit: cr });
  });
  return { rows: rows, totalDebit: td, totalCredit: tc, balanced: td === tc };
}

function profitAndLoss(fromDate, toDate) {
  var b = balances(toDate, fromDate);
  var income = [], expense = [], ti = 0, te = 0;
  book.accounts.forEach(function (a) {
    var net = b[a.code] || 0;
    if (!net) return;
    if (a.type === "income") { var amt = -net; ti += amt; income.push({ code: a.code, name: a.name, amount: amt }); }
    if (a.type === "expense") { te += net; expense.push({ code: a.code, name: a.name, amount: net }); }
  });
  return { income: income, expense: expense, totalIncome: ti, totalExpense: te, net: ti - te };
}

function balanceSheet(asAt) {
  var b = balances(asAt);
  var assets = [], liabilities = [], equity = [];
  var ta = 0, tl = 0, teq = 0;
  book.accounts.forEach(function (a) {
    var net = b[a.code] || 0;
    if (!net) return;
    if (a.type === "asset") { ta += net; assets.push({ code: a.code, name: a.name, amount: net }); }
    if (a.type === "liability") { var l = -net; tl += l; liabilities.push({ code: a.code, name: a.name, amount: l }); }
    if (a.type === "equity") { var q = -net; teq += q; equity.push({ code: a.code, name: a.name, amount: q }); }
  });
  var pl = profitAndLoss(null, asAt);
  var totalEquity = teq + pl.net;
  return {
    assets: assets, liabilities: liabilities, equity: equity,
    totalAssets: ta, totalLiabilities: tl, postedEquity: teq,
    result: pl.net, totalEquity: totalEquity,
    difference: ta - (tl + totalEquity)
  };
}

/* ============================================================
   VIEWS
   ============================================================ */

function setView(v) {
  view = v;
  $$(".nav-item").forEach(function (b) { b.classList.toggle("is-active", b.dataset.view === v); });
  $$(".view").forEach(function (s) { s.classList.toggle("is-active", s.dataset.view === v); });
  if (v === "overview") renderOverview();
  if (v === "journal") renderJournal();
  if (v === "ledger") renderLedger();
  if (v === "reports") renderReports();
  if (v === "accounts") renderAccounts();
  if (v === "documents") renderDocuments();
}

/* ---------------------------------------------------------------- overview */
function money(cents, cls) {
  var s = el("div", "v" + (cents < 0 ? " neg" : "") + (cls ? " " + cls : ""));
  s.appendChild(el("span", "cur", sym()));
  s.appendChild(document.createTextNode(fmt(cents)));
  return s;
}

function fyStart() {
  // Financial year containing today, from the company's FY end (MM-DD).
  var parts = (book.company.fyEnd || "03-31").split("-");
  var endM = parseInt(parts[0], 10), endD = parseInt(parts[1], 10);
  var now = new Date();
  var endThisYear = new Date(now.getFullYear(), endM - 1, endD);
  var startYear = now > endThisYear ? now.getFullYear() : now.getFullYear() - 1;
  var d = new Date(startYear, endM - 1, endD);
  d.setDate(d.getDate() + 1);
  return ymd(d);
}

function renderOverview() {
  var host = $("#overview-body");
  host.textContent = "";

  var b = balances(null);
  var cash = (b["1000"] || 0) + (b["1010"] || 0);
  var receivable = b["1100"] || 0;
  var payable = -(b["2000"] || 0);
  var pl = profitAndLoss(fyStart(), null);
  var bs = balanceSheet(null);
  var drafts = book.documents.filter(function (d) { return d.status !== "posted"; });

  $("#ov-greeting").textContent = book.company.name || "Overview";
  $("#ov-sub").textContent = book.journal.length
    ? "Financial year from " + fyStart() + " · every figure recomputed from " +
      book.journal.length + (book.journal.length === 1 ? " entry" : " entries")
    : "Nothing posted yet. Import a document or add an entry to begin.";

  /* ---- KPI tiles ---- */
  var kpis = el("div", "kpis");
  function tile(label, cents, sub, cls) {
    var c = el("div", "kpi " + (cls || ""));
    c.appendChild(el("span", "lbl", label));
    c.appendChild(money(cents));
    if (sub) c.appendChild(el("div", "sub", sub));
    kpis.appendChild(c);
  }
  tile("Cash on hand", cash, "Bank and petty cash", cash > 0 ? "good" : "");
  tile("Owed to you", receivable, "Accounts receivable", "info");
  tile("You owe", payable, "Accounts payable", payable > 0 ? "warn" : "");
  tile(pl.net >= 0 ? "Profit this year" : "Loss this year", pl.net,
    "Since " + fyStart(), pl.net >= 0 ? "good" : "warn");
  host.appendChild(kpis);

  if (!book.journal.length && !book.documents.length) {
    var es = el("div", "empty-state");
    var mark = el("span", "mark");
    mark.innerHTML = "<i></i><i></i><i></i><u></u>";
    es.appendChild(mark);
    es.appendChild(el("h3", null, "Your books are empty"));
    es.appendChild(el("p", null, "Drop a few invoices in and LEDGER will read them and draft the entries. Or post the first entry by hand — it only takes a moment."));
    var row = el("div", "btn-row");
    var b1 = el("button", "btn", "Import documents");
    b1.addEventListener("click", pickDocuments);
    var b2 = el("button", "btn btn-ghost", "Load a worked example");
    b2.addEventListener("click", function () { $("#drop-demo").click(); setView("overview"); });
    row.appendChild(b1); row.appendChild(b2);
    es.appendChild(row);
    host.appendChild(es);
    return;
  }

  /* ---- panels ---- */
  var panels = el("div", "panels");

  // recent entries
  var p1 = el("div", "panel");
  var h1 = el("div", "panel-head");
  h1.appendChild(el("h2", null, "Recent entries"));
  var see = el("button", "btn btn-ghost btn-sm", "Open journal");
  see.addEventListener("click", function () { setView("journal"); });
  h1.appendChild(see);
  p1.appendChild(h1);
  var b1b = el("div", "panel-body");
  var recent = book.journal.slice().sort(function (x, y) { return x.date < y.date ? 1 : -1; }).slice(0, 7);
  if (!recent.length) {
    b1b.appendChild(el("p", "empty", "No entries posted yet."));
  } else {
    recent.forEach(function (e) {
      var t = entryTotals(e);
      var r = el("div", "row");
      r.appendChild(el("span", "d", e.date));
      r.appendChild(el("span", "t", e.memo || "(no narration)"));
      r.appendChild(el("span", "a", sym() + fmt(t.debit)));
      b1b.appendChild(r);
    });
  }
  p1.appendChild(b1b);
  panels.appendChild(p1);

  // needs attention
  var p2 = el("div", "panel");
  var h2 = el("div", "panel-head");
  h2.appendChild(el("h2", null, "Needs attention"));
  p2.appendChild(h2);
  var b2b = el("div", "panel-body");
  var items = 0;

  if (drafts.length) {
    items++;
    var t1 = el("div", "todo");
    t1.appendChild(el("span", "dot"));
    var w1 = el("div");
    w1.appendChild(el("b", null, drafts.length + (drafts.length === 1 ? " document" : " documents") + " not posted"));
    w1.appendChild(el("span", null, "Read and drafted, waiting for you to check them."));
    t1.appendChild(w1);
    var go1 = el("button", null, "Review");
    go1.addEventListener("click", function () { setView("documents"); });
    t1.appendChild(go1);
    b2b.appendChild(t1);
  }

  if (bs.difference !== 0) {
    items++;
    var t2 = el("div", "todo");
    t2.appendChild(el("span", "dot"));
    var w2 = el("div");
    w2.appendChild(el("b", null, "Balance sheet is out by " + sym() + fmt(Math.abs(bs.difference))));
    w2.appendChild(el("span", null, "This should be impossible. The file was probably edited outside the app."));
    t2.appendChild(w2);
    b2b.appendChild(t2);
  }

  if (dirty) {
    items++;
    var t3 = el("div", "todo");
    t3.appendChild(el("span", "dot"));
    var w3 = el("div");
    w3.appendChild(el("b", null, "Unsaved changes"));
    w3.appendChild(el("span", null, "Autosaved locally, but not written to your book file yet."));
    t3.appendChild(w3);
    var go3 = el("button", null, "Save");
    go3.addEventListener("click", function () { doSave(false).then(function () { renderOverview(); }); });
    t3.appendChild(go3);
    b2b.appendChild(t3);
  }

  if (!items) {
    var ok = el("div", "todo");
    ok.appendChild(el("span", "dot ok"));
    var w4 = el("div");
    w4.appendChild(el("b", null, "Nothing outstanding"));
    w4.appendChild(el("span", null, "Every document is posted and the books balance."));
    ok.appendChild(w4);
    b2b.appendChild(ok);
  }
  p2.appendChild(b2b);
  panels.appendChild(p2);

  host.appendChild(panels);
}

function paintSaveState() {
  var n = $("#save-state");
  n.textContent = dirty ? "Unsaved changes" : "Saved";
  n.classList.toggle("dirty", dirty);
  paintEquation();
  paintBadge();
  if (view === "overview") renderOverview();
}

/** Count of documents read but not yet posted, shown on the Documents tab. */
function paintBadge() {
  var n = book.documents.filter(function (d) { return d.status !== "posted"; }).length;
  var b = $("#badge-docs");
  if (!b) return;
  b.textContent = String(n);
  b.hidden = n === 0;
}

function paintEquation() {
  var bs = balanceSheet(null);
  var tb = trialBalance(null);
  var s = $("#eq-state");
  var ok = tb.balanced && bs.difference === 0;
  s.textContent = ok ? (book.journal.length ? "In balance" : "Empty book") : "Off by " + fmt(Math.abs(bs.difference));
  s.className = "eq-state " + (ok ? "ok" : "bad");
}

/* ---------------------------------------------------------------- accounts */
function renderAccounts() {
  var host = $("#accounts-body");
  host.textContent = "";
  var b = balances(null);

  var wrap = el("div", "tbl-wrap");
  var t = el("table");
  var thead = el("thead");
  var hr = el("tr");
  ["Code", "Account", "Type", "Balance", ""].forEach(function (h, i) {
    var th = el("th", i === 3 ? "num" : null, h);
    hr.appendChild(th);
  });
  thead.appendChild(hr);
  t.appendChild(thead);

  var tb = el("tbody");
  TYPE_ORDER.forEach(function (type) {
    var list = book.accounts.filter(function (a) { return a.type === type; });
    if (!list.length) return;
    var hrow = el("tr", "head-row");
    var hc = el("td", null, TYPE_LABEL[type]);
    hc.colSpan = 5;
    hrow.appendChild(hc);
    tb.appendChild(hrow);

    list.forEach(function (a) {
      var net = b[a.code] || 0;
      var shown = isDebitNormal(a.type) ? net : -net;
      var tr = el("tr");
      tr.appendChild(el("td", "mono", a.code));
      tr.appendChild(el("td", null, a.name));
      tr.appendChild(el("td", null, TYPE_ONE[a.type] || a.type));
      var bc = el("td", "num" + (shown < 0 ? " neg" : ""), shown ? fmt(shown) : "—");
      tr.appendChild(bc);

      var act = el("td");
      if (!net) {
        var del = el("button", "icon-btn", "×");
        del.title = "Delete account";
        del.addEventListener("click", function () {
          book.accounts = book.accounts.filter(function (x) { return x.code !== a.code; });
          markDirty(); renderAccounts(); refreshAccountPickers();
        });
        act.appendChild(del);
      }
      tr.appendChild(act);
      tb.appendChild(tr);
    });
  });
  t.appendChild(tb);
  wrap.appendChild(t);
  host.appendChild(wrap);
  host.appendChild(el("p", "hint", "An account with postings against it cannot be deleted — that would orphan an entry and break the trial balance."));
}

/* ---------------------------------------------------------------- journal */
function renderJournal() {
  var host = $("#journal-list");
  host.textContent = "";
  if (!book.journal.length) {
    host.appendChild(el("p", "empty", "No entries yet. Import a document or add one by hand."));
    return;
  }
  var list = book.journal.slice().sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });

  var wrap = el("div", "tbl-wrap");
  var t = el("table");
  var thead = el("thead");
  var hr = el("tr");
  ["Date", "Narration", "Ref", "Account", "Debit", "Credit", ""].forEach(function (h, i) {
    hr.appendChild(el("th", (i === 4 || i === 5) ? "num" : null, h));
  });
  thead.appendChild(hr);
  t.appendChild(thead);
  var tb = el("tbody");

  list.forEach(function (e) {
    e.lines.forEach(function (l, i) {
      if (!l.account) return;
      var tr = el("tr");
      tr.appendChild(el("td", "mono", i === 0 ? e.date : ""));
      tr.appendChild(el("td", null, i === 0 ? (e.memo || "") : ""));
      tr.appendChild(el("td", "mono", i === 0 ? (e.ref || "") : ""));
      var ac = el("td", null, accountLabel(l.account));
      if (l.credit) ac.style.paddingLeft = "2rem";
      tr.appendChild(ac);
      tr.appendChild(el("td", "num", fmt(l.debit || 0, true)));
      tr.appendChild(el("td", "num", fmt(l.credit || 0, true)));
      var act = el("td");
      if (i === 0) {
        var ed = el("button", "icon-btn", "✎");
        ed.title = "Edit entry";
        ed.addEventListener("click", function () { openEntry(e); });
        act.appendChild(ed);
        var del = el("button", "icon-btn", "×");
        del.title = "Delete entry";
        del.addEventListener("click", function () {
          book.journal = book.journal.filter(function (x) { return x.id !== e.id; });
          book.documents.forEach(function (d) { if (d.journalId === e.id) { d.journalId = null; d.status = "draft"; } });
          markDirty(); renderJournal(); toast("Entry deleted");
        });
        act.appendChild(del);
      }
      tr.appendChild(act);
      tb.appendChild(tr);
    });
  });

  t.appendChild(tb);
  wrap.appendChild(t);
  host.appendChild(wrap);
}

/* ---------------------------------------------------------------- ledger */
function refreshAccountPickers() {
  var sel = $("#ledger-account");
  var prev = sel.value;
  sel.textContent = "";
  book.accounts.forEach(function (a) {
    var o = el("option", null, a.code + " " + a.name);
    o.value = a.code;
    sel.appendChild(o);
  });
  if (prev) sel.value = prev;
}

function renderLedger() {
  refreshAccountPickers();
  var code = $("#ledger-account").value || (book.accounts[0] && book.accounts[0].code);
  var host = $("#ledger-body");
  host.textContent = "";
  if (!code) return;
  var acct = accountByCode(code);
  var rows = postings(null).filter(function (p) { return p.account === code; });

  if (!rows.length) {
    host.appendChild(el("p", "empty", "Nothing posted to " + accountLabel(code) + " yet."));
    return;
  }

  var wrap = el("div", "tbl-wrap");
  var t = el("table");
  var thead = el("thead");
  var hr = el("tr");
  ["Date", "Narration", "Ref", "Debit", "Credit", "Balance"].forEach(function (h, i) {
    hr.appendChild(el("th", i >= 3 ? "num" : null, h));
  });
  thead.appendChild(hr);
  t.appendChild(thead);

  var tb = el("tbody");
  var run = 0, td = 0, tc = 0;
  rows.forEach(function (p) {
    run += p.debit - p.credit;
    td += p.debit; tc += p.credit;
    var tr = el("tr");
    tr.appendChild(el("td", "mono", p.date));
    tr.appendChild(el("td", null, p.memo || ""));
    tr.appendChild(el("td", "mono", p.ref || ""));
    tr.appendChild(el("td", "num", fmt(p.debit, true)));
    tr.appendChild(el("td", "num", fmt(p.credit, true)));
    var shown = isDebitNormal(acct.type) ? run : -run;
    tr.appendChild(el("td", "num" + (shown < 0 ? " neg" : ""), fmt(shown)));
    tb.appendChild(tr);
  });

  var tr2 = el("tr", "total");
  tr2.appendChild(el("td", null, "Closing"));
  tr2.appendChild(el("td", null, ""));
  tr2.appendChild(el("td", null, ""));
  tr2.appendChild(el("td", "num", fmt(td)));
  tr2.appendChild(el("td", "num", fmt(tc)));
  var closing = isDebitNormal(acct.type) ? run : -run;
  tr2.appendChild(el("td", "num" + (closing < 0 ? " neg" : ""), fmt(closing)));
  tb.appendChild(tr2);

  t.appendChild(tb);
  wrap.appendChild(t);
  host.appendChild(wrap);
  host.appendChild(el("p", "hint", acct.type === "asset" || acct.type === "expense"
    ? "A debit balance is shown positive, which is the normal side for this account."
    : "A credit balance is shown positive, which is the normal side for this account."));
}

/* ---------------------------------------------------------------- reports */
function simpleTable(headers, rows, foot) {
  var wrap = el("div", "tbl-wrap");
  var t = el("table");
  var thead = el("thead");
  var hr = el("tr");
  headers.forEach(function (h, i) { hr.appendChild(el("th", i > 0 ? "num" : null, h)); });
  thead.appendChild(hr);
  t.appendChild(thead);
  var tb = el("tbody");
  rows.forEach(function (r) {
    var tr = el("tr", r.cls || null);
    r.cells.forEach(function (c, i) {
      tr.appendChild(el("td", i > 0 ? ("num" + (r.neg && r.neg[i] ? " neg" : "")) : null, c));
    });
    tb.appendChild(tr);
  });
  if (foot) {
    foot.forEach(function (r) {
      var tr = el("tr", r.cls || "total");
      r.cells.forEach(function (c, i) { tr.appendChild(el("td", i > 0 ? "num" : null, c)); });
      tb.appendChild(tr);
    });
  }
  t.appendChild(tb);
  wrap.appendChild(t);
  return wrap;
}

function renderReports() {
  var from = $("#rep-from").value || null;
  var to = $("#rep-to").value || null;
  var host = $("#reports-body");
  host.textContent = "";

  if (!book.journal.length) {
    host.appendChild(el("p", "empty", "Nothing to report yet — post an entry first."));
    return;
  }

  /* trial balance */
  var tb = trialBalance(to);
  var b1 = el("div", "report-block");
  var h1 = el("h2", null, "Trial balance");
  h1.appendChild(el("span", "lbl", to ? "as at " + to : "all dates"));
  b1.appendChild(h1);
  b1.appendChild(simpleTable(
    ["Account", "Debit", "Credit"],
    tb.rows.map(function (r) { return { cells: [r.code + " " + r.name, fmt(r.debit, true), fmt(r.credit, true)] }; }),
    [{ cells: ["Total", fmt(tb.totalDebit), fmt(tb.totalCredit)] }]
  ));
  b1.appendChild(el("p", "hint", tb.balanced
    ? "Debits equal credits. The book is internally consistent."
    : "Debits and credits disagree — this should be impossible and means the file was edited outside the app."));
  host.appendChild(b1);

  /* profit and loss */
  var pl = profitAndLoss(from, to);
  var b2 = el("div", "report-block");
  var h2 = el("h2", null, "Profit and loss");
  h2.appendChild(el("span", "lbl", (from || "start") + " to " + (to || "today")));
  b2.appendChild(h2);
  var plRows = [];
  plRows.push({ cells: ["Income", ""], cls: "head-row" });
  pl.income.forEach(function (r) { plRows.push({ cells: [r.code + " " + r.name, fmt(r.amount)] }); });
  plRows.push({ cells: ["Total income", fmt(pl.totalIncome)], cls: "sub" });
  plRows.push({ cells: ["Expenses", ""], cls: "head-row" });
  pl.expense.forEach(function (r) { plRows.push({ cells: [r.code + " " + r.name, fmt(r.amount)] }); });
  plRows.push({ cells: ["Total expenses", fmt(pl.totalExpense)], cls: "sub" });
  b2.appendChild(simpleTable(
    ["", sym() + " amount"],
    plRows,
    [{ cells: [pl.net >= 0 ? "Profit for the period" : "Loss for the period", fmt(pl.net)] }]
  ));
  host.appendChild(b2);

  /* balance sheet */
  var bs = balanceSheet(to);
  var b3 = el("div", "report-block");
  var h3 = el("h2", null, "Balance sheet");
  h3.appendChild(el("span", "lbl", "as at " + (to || "today")));
  b3.appendChild(h3);
  var bsRows = [];
  bsRows.push({ cells: ["Assets", ""], cls: "head-row" });
  bs.assets.forEach(function (r) { bsRows.push({ cells: [r.code + " " + r.name, fmt(r.amount)] }); });
  bsRows.push({ cells: ["Total assets", fmt(bs.totalAssets)], cls: "sub" });
  bsRows.push({ cells: ["Liabilities", ""], cls: "head-row" });
  bs.liabilities.forEach(function (r) { bsRows.push({ cells: [r.code + " " + r.name, fmt(r.amount)] }); });
  bsRows.push({ cells: ["Total liabilities", fmt(bs.totalLiabilities)], cls: "sub" });
  bsRows.push({ cells: ["Equity", ""], cls: "head-row" });
  bs.equity.forEach(function (r) { bsRows.push({ cells: [r.code + " " + r.name, fmt(r.amount)] }); });
  bsRows.push({ cells: ["Result not yet closed to reserves", fmt(bs.result)] });
  bsRows.push({ cells: ["Total equity", fmt(bs.totalEquity)], cls: "sub" });
  b3.appendChild(simpleTable(
    ["", sym() + " amount"],
    bsRows,
    [{ cells: ["Liabilities and equity", fmt(bs.totalLiabilities + bs.totalEquity)] }]
  ));
  b3.appendChild(el("p", "hint", bs.difference === 0
    ? "Assets equal liabilities plus equity. The sheet balances."
    : "Out by " + fmt(bs.difference) + ". Check for an entry posted outside the app."));
  host.appendChild(b3);
}

/* ============================================================
   ENTRY EDITOR
   ============================================================ */
function blankLine() { return { account: "", debit: 0, credit: 0 }; }

function openEntry(entry) {
  editing = entry
    ? JSON.parse(JSON.stringify(entry))
    : { id: uid("je"), date: today(), memo: "", ref: "", lines: [blankLine(), blankLine()] };
  if (editing.lines.length < 2) editing.lines.push(blankLine());

  $("#modal-title").textContent = entry ? "Edit journal entry" : "New journal entry";
  $("#e-date").value = editing.date;
  $("#e-memo").value = editing.memo || "";
  $("#e-ref").value = editing.ref || "";
  renderLines();
  $("#modal").hidden = false;
  setTimeout(function () { $("#e-memo").focus(); }, 30);
}

function closeEntry() {
  $("#modal").hidden = true;
  editing = null;
}

function renderLines() {
  var host = $("#e-lines");
  host.textContent = "";
  editing.lines.forEach(function (line, idx) {
    var row = el("div", "line");

    var sel = el("select");
    var blank = el("option", null, "— choose account —");
    blank.value = "";
    sel.appendChild(blank);
    TYPE_ORDER.forEach(function (type) {
      var group = document.createElement("optgroup");
      group.label = TYPE_LABEL[type];
      book.accounts.filter(function (a) { return a.type === type; }).forEach(function (a) {
        var o = el("option", null, a.code + " " + a.name);
        o.value = a.code;
        group.appendChild(o);
      });
      if (group.childNodes.length) sel.appendChild(group);
    });
    sel.value = line.account || "";
    sel.addEventListener("change", function () { line.account = sel.value; paintTotals(); });
    row.appendChild(sel);

    var dr = el("input");
    dr.type = "text";
    dr.inputMode = "decimal";
    dr.placeholder = "0.00";
    dr.value = line.debit ? fmt(line.debit) : "";
    dr.addEventListener("input", function () {
      line.debit = parseMoney(dr.value);
      if (line.debit) { line.credit = 0; cr.value = ""; }
      paintTotals();
    });
    row.appendChild(dr);

    var cr = el("input");
    cr.type = "text";
    cr.inputMode = "decimal";
    cr.placeholder = "0.00";
    cr.value = line.credit ? fmt(line.credit) : "";
    cr.addEventListener("input", function () {
      line.credit = parseMoney(cr.value);
      if (line.credit) { line.debit = 0; dr.value = ""; }
      paintTotals();
    });
    row.appendChild(cr);

    var rm = el("button", "icon-btn", "×");
    rm.title = "Remove line";
    rm.addEventListener("click", function () {
      if (editing.lines.length <= 2) { toast("An entry needs at least two lines"); return; }
      editing.lines.splice(idx, 1);
      renderLines();
    });
    row.appendChild(rm);

    host.appendChild(row);
  });
  paintTotals();
}

function paintTotals() {
  var t = entryTotals(editing);
  var host = $("#e-totals");
  host.textContent = "";
  host.appendChild(el("span", null, "Totals"));
  host.appendChild(el("span", null, fmt(t.debit)));
  host.appendChild(el("span", null, fmt(t.credit)));
  host.appendChild(el("span", null, ""));

  var msg = $("#e-msg");
  var diff = t.debit - t.credit;
  if (!t.debit && !t.credit) { msg.textContent = "Enter the amounts."; msg.className = "modal-msg"; }
  else if (diff === 0) { msg.textContent = "Balanced — ready to post."; msg.className = "modal-msg ok"; }
  else { msg.textContent = "Out of balance by " + sym() + fmt(Math.abs(diff)); msg.className = "modal-msg bad"; }
  $("#e-post").disabled = diff !== 0 || !t.debit;
}

function postEntry() {
  editing.date = $("#e-date").value;
  editing.memo = $("#e-memo").value.trim();
  editing.ref = $("#e-ref").value.trim();
  editing.lines = editing.lines.filter(function (l) { return l.account && ((l.debit || 0) || (l.credit || 0)); });

  var err = validateEntry(editing);
  if (err) { toast(err); return; }

  var i = -1;
  for (var k = 0; k < book.journal.length; k++) if (book.journal[k].id === editing.id) i = k;
  if (i >= 0) book.journal[i] = editing; else book.journal.push(editing);

  markDirty();
  closeEntry();
  renderJournal();
  renderDocuments();
  toast("Entry posted");
}

/* ============================================================
   DOCUMENT INTAKE
   ============================================================ */
if (window.pdfjsLib) {
  try {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = "../vendor/pdf.worker.min.js";
  } catch (e) { /* main-thread fallback */ }
}

function readPdfBuffer(buf, onPage) {
  return window.pdfjsLib.getDocument({ data: buf, isEvalSupported: false }).promise.then(function (doc) {
    var n = doc.numPages;
    var want = Math.min(n, 12);
    var chunks = [];
    var seq = Promise.resolve();
    for (var i = 1; i <= want; i++) {
      (function (pno) {
        seq = seq.then(function () {
          return doc.getPage(pno).then(function (page) {
            return page.getTextContent().then(function (tc) {
              var line = "", out = [], lastY = null;
              tc.items.forEach(function (it) {
                if (!it.str) return;
                var y = it.transform ? Math.round(it.transform[5]) : null;
                if (lastY !== null && y !== null && Math.abs(y - lastY) > 2) { out.push(line.trim()); line = ""; }
                line += it.str + " ";
                lastY = y;
              });
              out.push(line.trim());
              chunks.push(out.join("\n"));
              if (onPage) onPage(pno, want);
            });
          });
        });
      })(i);
    }
    return seq.then(function () { return chunks.join("\n"); });
  });
}

var MONTHS = "january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec";

function grabMoney(text, patterns) {
  for (var i = 0; i < patterns.length; i++) {
    var m = text.match(patterns[i]);
    if (m && m[1]) {
      var v = parseMoney(m[1]);
      if (v) return v;
    }
  }
  return 0;
}

function grabDate(text) {
  var pats = [
    new RegExp("(?:invoice|bill|document|issue|statement)\\s*date\\s*:?\\s*(\\d{1,2}\\s+(?:" + MONTHS + ")[a-z]*\\.?,?\\s+\\d{4})", "i"),
    new RegExp("(?:invoice|bill|document|issue|statement)\\s*date\\s*:?\\s*((?:" + MONTHS + ")[a-z]*\\.?\\s+\\d{1,2},?\\s+\\d{4})", "i"),
    /(?:invoice|bill|document|issue|statement)\s*date\s*:?\s*(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4})/i,
    new RegExp("\\b(\\d{1,2}\\s+(?:" + MONTHS + ")[a-z]*\\.?,?\\s+\\d{4})\\b", "i"),
    /\b(\d{4}-\d{2}-\d{2})\b/
  ];
  for (var i = 0; i < pats.length; i++) {
    var m = text.match(pats[i]);
    if (m) {
      var raw = m[1].replace(/(\d)(st|nd|rd|th)/gi, "$1");
      // An ISO-looking string is already what we want; parsing it would
      // reintroduce the UTC shift.
      if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
      var d = new Date(raw);
      if (!isNaN(d.getTime())) return ymd(d);
    }
  }
  return today();
}

var EXPENSE_RULES = [
  { re: /freight|shipping|courier|drayage|haulage|transport|delivery|logistics/i, code: "6400" },
  { re: /\brent\b|lease\s+of\s+premises|office\s+rent/i, code: "6100" },
  { re: /electricity|\bpower\b|water\s+bill|internet|broadband|telephone|mobile\s+bill|utilit/i, code: "6200" },
  { re: /salary|salaries|payroll|wages|staff\s+cost/i, code: "6000" },
  { re: /legal|audit|consult|professional\s+fee|advisory|accounting\s+fee/i, code: "6300" },
  { re: /software|subscription|licen[sc]e|saas|hosting|cloud/i, code: "6500" },
  { re: /goods|materials|stock|purchase\s+of|raw\s+material/i, code: "5000" }
];

function guessExpenseAccount(text) {
  for (var i = 0; i < EXPENSE_RULES.length; i++) if (EXPENSE_RULES[i].re.test(text)) return EXPENSE_RULES[i].code;
  return "6900";
}

function classifyDocument(name, text) {
  var total = grabMoney(text, [
    /(?:total\s+amount\s+(?:due|payable)|amount\s+due|balance\s+due|grand\s+total|invoice\s+total|total\s+due)\s*:?\s*[^0-9\-(]{0,12}([0-9][0-9,]*\.?[0-9]{0,2})/i,
    /\btotal\b\s*:?\s*[^0-9\-(]{0,12}([0-9][0-9,]*\.?[0-9]{0,2})/i
  ]);
  var tax = grabMoney(text, [
    /(?:total\s+tax|sales\s+tax|\bvat\b|\bgst\b|\bigst\b|\bcgst\b|\bsgst\b|tax\s+amount)\s*:?\s*[^0-9\-(]{0,12}([0-9][0-9,]*\.?[0-9]{0,2})/i
  ]);
  var sub = grabMoney(text, [
    /(?:sub\s*-?\s*total|taxable\s+value|net\s+amount)\s*:?\s*[^0-9\-(]{0,12}([0-9][0-9,]*\.?[0-9]{0,2})/i
  ]);

  // Keep the three consistent: net + tax must equal total.
  if (total && tax && !sub) sub = total - tax;
  if (!total && sub) total = sub + tax;
  if (sub + tax !== total) sub = total - tax;

  var noM = text.match(/(?:invoice|bill|document)\s*(?:no\.?|number|#)\s*:?\s*([A-Za-z0-9\/\-]{2,24})/i);
  // Specific vendor labels first, case-insensitively. A bare "from" is too
  // loose to lead with — and without the /i flag "Billed by:" never matched,
  // so the counterparty fell through to whoever was in "Bill To".
  var vendorM = text.match(/(?:billed\s+by|sold\s+by|supplied\s+by|vendor|supplier|seller)\s*:?\s*\n?\s*([A-Z][A-Za-z0-9&.,'\- ]{2,50})/i)
    || text.match(/\bfrom\s*:\s*\n?\s*([A-Z][A-Za-z0-9&.,'\- ]{2,50})/i);
  var billToM = text.match(/(?:bill\s*(?:ed)?\s*to|invoice\s+to|customer)\s*:?\s*\n?\s*([A-Z][A-Za-z0-9&.,'\- ]{2,50})/i);

  var weAreBilled = false;
  if (billToM && book.company.name) {
    var a = billToM[1].toLowerCase().replace(/[^a-z]/g, "");
    var b = book.company.name.toLowerCase().replace(/[^a-z]/g, "");
    if (a && b && (a.indexOf(b) >= 0 || b.indexOf(a) >= 0)) weAreBilled = true;
  }
  var isSales = /\b(?:our\s+invoice|tax\s+invoice\s+from\s+us)\b/i.test(text) ? true : !weAreBilled && !!billToM && false;

  return {
    id: uid("doc"),
    file: name,
    kind: /payslip|salary\s+slip/i.test(text) ? "payslip"
      : /bank\s+statement|statement\s+of\s+account/i.test(text) ? "statement"
      : /credit\s+note/i.test(text) ? "creditnote"
      : "invoice",
    direction: isSales ? "sale" : "purchase",
    number: noM ? noM[1].trim() : "",
    date: grabDate(text),
    // Both sides are kept. Which one is "the other party" depends on the
    // direction, and the direction can be flipped by the user afterwards.
    vendor: (vendorM && vendorM[1].trim()) || "",
    billTo: (billToM && billToM[1].trim()) || "",
    total: total,
    tax: tax,
    net: sub,
    expenseCode: guessExpenseAccount(text),
    status: "draft",
    journalId: null
  };
}

/** The other side of the transaction: our customer on a sale, our supplier on a purchase. */
function partyFor(doc) {
  if (doc.direction === "sale") return doc.billTo || doc.vendor || doc.counterparty || "";
  return doc.vendor || doc.billTo || doc.counterparty || "";
}

/** Build the proposed entry for a document, without posting it. */
function draftFor(doc) {
  var lines = [];
  var memo = (doc.direction === "sale" ? "Invoice to " : "Bill from ") + (partyFor(doc) || "unnamed party");
  if (doc.direction === "sale") {
    lines.push({ account: "1100", debit: doc.total, credit: 0 });
    lines.push({ account: "4000", debit: 0, credit: doc.net });
    if (doc.tax) lines.push({ account: "2100", debit: 0, credit: doc.tax });
  } else {
    lines.push({ account: doc.expenseCode, debit: doc.net, credit: 0 });
    if (doc.tax) lines.push({ account: "1300", debit: doc.tax, credit: 0 });
    lines.push({ account: "2000", debit: 0, credit: doc.total });
  }
  return { id: uid("je"), date: doc.date, memo: memo, ref: doc.number || "", lines: lines, source: doc.id };
}

function renderDocuments() {
  var host = $("#doc-list");
  host.textContent = "";
  paintBadge();
  if (!book.documents.length) return;

  var pending = book.documents.filter(function (d) { return d.status !== "posted"; }).length;
  if (pending > 1) {
    var bar = el("div", "btn-row");
    bar.style.margin = "1.25rem 0 .25rem";
    var all = el("button", "btn btn-sm", "Post all " + pending + " drafts");
    all.addEventListener("click", function () {
      var posted = 0;
      book.documents.forEach(function (d) {
        if (d.status === "posted") return;
        var e = draftFor(d);
        if (validateEntry(e) !== null) return;
        book.journal.push(e);
        d.journalId = e.id;
        d.status = "posted";
        posted++;
      });
      markDirty();
      renderDocuments();
      toast(posted + (posted === 1 ? " entry posted" : " entries posted"));
    });
    bar.appendChild(all);
    var note = el("span", "hint");
    note.style.alignSelf = "center";
    note.style.marginTop = "0";
    note.textContent = "Check them first — the expense account is a guess.";
    bar.appendChild(note);
    host.appendChild(bar);
  }

  book.documents.slice().reverse().forEach(function (doc) {
    var card = el("div", "doc");

    var head = el("div", "doc-head");
    head.appendChild(el("span", "pill", doc.direction === "sale" ? "SALE" : "PURCHASE"));
    head.appendChild(el("span", "doc-name", doc.file));
    head.appendChild(el("span", "pill " + (doc.status === "posted" ? "posted" : "draft"),
      doc.status === "posted" ? "POSTED" : "DRAFT"));
    card.appendChild(head);

    var body = el("div", "doc-body");

    var facts = el("dl", "doc-facts");
    function fact(k, v) {
      if (!v) return;
      facts.appendChild(el("dt", null, k));
      facts.appendChild(el("dd", null, v));
    }
    fact("Date", doc.date);
    fact(doc.direction === "sale" ? "Customer" : "Supplier", partyFor(doc) || "—");
    fact("Number", doc.number || "—");
    fact("Net", sym() + fmt(doc.net));
    fact("Tax", sym() + fmt(doc.tax));
    fact("Total", sym() + fmt(doc.total));
    body.appendChild(facts);

    var side = el("div", "doc-draft");
    side.appendChild(el("span", "lbl", doc.status === "posted" ? "Posted entry" : "Proposed entry"));
    var entry = doc.journalId
      ? book.journal.filter(function (j) { return j.id === doc.journalId; })[0]
      : draftFor(doc);
    if (entry) {
      entry.lines.forEach(function (l) {
        var row = el("div", "mini-line" + (l.credit ? " cr" : ""));
        row.appendChild(el("span", null, (l.credit ? "  " : "") + accountLabel(l.account)));
        row.appendChild(el("span", null, (l.debit ? "Dr " : "Cr ") + fmt(l.debit || l.credit)));
        side.appendChild(row);
      });
    }

    var acts = el("div", "doc-acts");
    if (doc.status !== "posted") {
      var post = el("button", "btn btn-sm", "Post this entry");
      post.addEventListener("click", function () {
        var e = draftFor(doc);
        var err = validateEntry(e);
        if (err) { toast(err); return; }
        book.journal.push(e);
        doc.journalId = e.id;
        doc.status = "posted";
        markDirty();
        renderDocuments();
        toast("Posted to the journal");
      });
      acts.appendChild(post);

      var edit = el("button", "btn btn-ghost btn-sm", "Adjust first");
      edit.addEventListener("click", function () {
        var e = draftFor(doc);
        openEntry(e);
      });
      acts.appendChild(edit);

      var flip = el("button", "btn btn-ghost btn-sm", doc.direction === "sale" ? "Treat as purchase" : "Treat as sale");
      flip.addEventListener("click", function () {
        doc.direction = doc.direction === "sale" ? "purchase" : "sale";
        markDirty(); renderDocuments();
      });
      acts.appendChild(flip);
    }
    var drop = el("button", "btn btn-ghost btn-sm", "Remove");
    drop.addEventListener("click", function () {
      book.documents = book.documents.filter(function (d) { return d.id !== doc.id; });
      markDirty(); renderDocuments();
    });
    acts.appendChild(drop);
    side.appendChild(acts);

    body.appendChild(side);
    card.appendChild(body);
    host.appendChild(card);
  });
}

function showProg(on, pct, txt) {
  var p = $("#prog");
  p.hidden = !on;
  $("#prog-fill").style.width = (pct || 0) + "%";
  if (txt) $("#prog-txt").textContent = txt;
}

function ingestFiles(items) {
  if (!items.length) return;
  var done = 0;
  showProg(true, 2, "Reading " + items.length + " document" + (items.length === 1 ? "" : "s"));
  var seq = Promise.resolve();

  items.forEach(function (item) {
    seq = seq.then(function () {
      var isPdf = /\.pdf$/i.test(item.name);
      if (isPdf && window.pdfjsLib && item.data) {
        return readPdfBuffer(item.data, function (p, n) {
          showProg(true, Math.round(((done + p / n) / items.length) * 100), "Reading " + item.name);
        }).then(function (text) {
          if (text && text.replace(/\s/g, "").length > 20) {
            book.documents.push(classifyDocument(item.name, text));
          } else {
            toast(item.name + " has no text layer — it is a scan");
          }
        }).catch(function () {
          toast("Could not read " + item.name);
        });
      }
      if (item.text != null) {
        book.documents.push(classifyDocument(item.name, item.text));
        return;
      }
      return Promise.resolve();
    }).then(function () {
      done++;
      showProg(true, Math.round((done / items.length) * 100), done + " of " + items.length + " read");
    });
  });

  seq.then(function () {
    showProg(true, 100, "Done");
    setTimeout(function () { showProg(false, 0); }, 900);
    markDirty();
    renderDocuments();
  });
}

/* ============================================================
   CSV EXPORT
   ============================================================ */
function csvCell(v) {
  var s = String(v == null ? "" : v);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function csvRows(rows) { return rows.map(function (r) { return r.map(csvCell).join(","); }).join("\r\n"); }

function journalCsv() {
  var rows = [["Date", "Entry", "Narration", "Reference", "Account code", "Account", "Debit", "Credit"]];
  book.journal.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; }).forEach(function (e) {
    e.lines.forEach(function (l) {
      rows.push([e.date, e.id, e.memo || "", e.ref || "", l.account, accountLabel(l.account),
        l.debit ? (l.debit / 100).toFixed(2) : "", l.credit ? (l.credit / 100).toFixed(2) : ""]);
    });
  });
  return csvRows(rows);
}

function reportsCsv() {
  var from = $("#rep-from").value || null;
  var to = $("#rep-to").value || null;
  var rows = [];
  rows.push([book.company.name + " — reports in " + book.company.currency]);
  rows.push([]);

  var tb = trialBalance(to);
  rows.push(["TRIAL BALANCE", to ? "as at " + to : "all dates"]);
  rows.push(["Code", "Account", "Debit", "Credit"]);
  tb.rows.forEach(function (r) {
    rows.push([r.code, r.name, r.debit ? (r.debit / 100).toFixed(2) : "", r.credit ? (r.credit / 100).toFixed(2) : ""]);
  });
  rows.push(["", "Total", (tb.totalDebit / 100).toFixed(2), (tb.totalCredit / 100).toFixed(2)]);
  rows.push([]);

  var pl = profitAndLoss(from, to);
  rows.push(["PROFIT AND LOSS", (from || "start") + " to " + (to || "today")]);
  rows.push(["Code", "Account", "Amount"]);
  pl.income.forEach(function (r) { rows.push([r.code, r.name, (r.amount / 100).toFixed(2)]); });
  rows.push(["", "Total income", (pl.totalIncome / 100).toFixed(2)]);
  pl.expense.forEach(function (r) { rows.push([r.code, r.name, (r.amount / 100).toFixed(2)]); });
  rows.push(["", "Total expenses", (pl.totalExpense / 100).toFixed(2)]);
  rows.push(["", pl.net >= 0 ? "Profit" : "Loss", (pl.net / 100).toFixed(2)]);
  rows.push([]);

  var bs = balanceSheet(to);
  rows.push(["BALANCE SHEET", "as at " + (to || "today")]);
  rows.push(["Code", "Account", "Amount"]);
  bs.assets.forEach(function (r) { rows.push([r.code, r.name, (r.amount / 100).toFixed(2)]); });
  rows.push(["", "Total assets", (bs.totalAssets / 100).toFixed(2)]);
  bs.liabilities.forEach(function (r) { rows.push([r.code, r.name, (r.amount / 100).toFixed(2)]); });
  rows.push(["", "Total liabilities", (bs.totalLiabilities / 100).toFixed(2)]);
  bs.equity.forEach(function (r) { rows.push([r.code, r.name, (r.amount / 100).toFixed(2)]); });
  rows.push(["", "Result not yet closed", (bs.result / 100).toFixed(2)]);
  rows.push(["", "Total equity", (bs.totalEquity / 100).toFixed(2)]);
  rows.push(["", "Difference (must be zero)", (bs.difference / 100).toFixed(2)]);

  return csvRows(rows);
}

/* ============================================================
   FILE OPERATIONS
   ============================================================ */
function doSave(saveAs) {
  if (!window.ledger) { toast("File access unavailable"); return Promise.resolve(false); }
  return window.ledger.saveBook(JSON.stringify(book, null, 2), saveAs).then(function (r) {
    if (r.ok) { dirty = false; paintSaveState(); toast("Saved"); return true; }
    if (!r.canceled) toast("Could not save: " + (r.error || "unknown error"));
    return false;
  });
}

function loadBookJson(json) {
  try {
    var b = JSON.parse(json);
    if (!b || !b.accounts || !b.journal) throw new Error("not a book");
    book = b;
    if (!book.documents) book.documents = [];
    if (!book.company) book.company = { name: "My Company", currency: "INR", fyEnd: "03-31" };
    dirty = false;
    syncCompanyFields();
    refreshAccountPickers();
    setView(view);
    paintSaveState();
    return true;
  } catch (e) {
    toast("That file is not a LEDGER book");
    return false;
  }
}

function syncCompanyFields() {
  $("#company-name").value = book.company.name || "";
  $("#currency").value = book.company.currency || "INR";
}

function confirmThen(action) {
  if (!dirty || !window.ledger) { action(); return; }
  window.ledger.confirmDiscard("This book has unsaved changes.").then(function (choice) {
    if (choice === "cancel") return;
    if (choice === "save") { doSave(false).then(function (ok) { if (ok) action(); }); return; }
    action();
  });
}

/* ============================================================
   WIRING
   ============================================================ */
$$(".nav-item").forEach(function (b) {
  b.addEventListener("click", function () { setView(b.dataset.view); });
});

$("#company-name").addEventListener("input", function () {
  book.company.name = this.value;
  markDirty();
});
$("#currency").addEventListener("change", function () {
  book.company.currency = this.value;
  markDirty();
  setView(view);
});

$("#btn-save").addEventListener("click", function () { doSave(false); });
$("#btn-import").addEventListener("click", pickDocuments);
$("#drop-pick").addEventListener("click", pickDocuments);
$("#btn-new-entry").addEventListener("click", function () { openEntry(null); });
$("#e-add-line").addEventListener("click", function () { editing.lines.push(blankLine()); renderLines(); });
$("#e-cancel").addEventListener("click", closeEntry);
$("#modal-close").addEventListener("click", closeEntry);
$("#e-post").addEventListener("click", postEntry);
$("#ledger-account").addEventListener("change", renderLedger);
$("#rep-from").addEventListener("change", renderReports);
$("#rep-to").addEventListener("change", renderReports);

document.addEventListener("keydown", function (e) {
  if (e.key !== "Escape") return;
  if (!$("#modal").hidden) { closeEntry(); return; }
  if (!$("#acct-modal").hidden) closeAccountModal();
});

$("#btn-export-journal").addEventListener("click", function () {
  if (!window.ledger) return;
  window.ledger.exportCsv("journal.csv", journalCsv()).then(function (r) {
    if (r.ok) toast("Journal exported");
  });
});
$("#btn-export-reports").addEventListener("click", function () {
  if (!window.ledger) return;
  window.ledger.exportCsv("reports.csv", reportsCsv()).then(function (r) {
    if (r.ok) toast("Reports exported");
  });
});

/* ---- add account (proper dialog, not a browser prompt) ---- */
function openAccountModal() {
  $("#acct-code").value = suggestCode("expense");
  $("#acct-name").value = "";
  $("#acct-msg").textContent = "";
  $("#acct-msg").className = "modal-msg";
  var exp = document.querySelector('input[name="acct-type"][value="expense"]');
  if (exp) exp.checked = true;
  $("#acct-modal").hidden = false;
  setTimeout(function () { $("#acct-name").focus(); }, 30);
}
function closeAccountModal() { $("#acct-modal").hidden = true; }

/** Next free code in the block that type usually occupies. */
function suggestCode(type) {
  var base = { asset: 1000, liability: 2000, equity: 3000, income: 4000, expense: 6000 }[type] || 6000;
  var used = book.accounts.map(function (a) { return parseInt(a.code, 10); })
    .filter(function (n) { return n >= base && n < base + 1000; });
  var n = base;
  while (used.indexOf(n) !== -1) n += 100;
  while (accountByCode(String(n))) n += 10;
  return String(n);
}

function currentType() {
  var r = document.querySelector('input[name="acct-type"]:checked');
  return r ? r.value : "expense";
}

function saveAccount() {
  var code = $("#acct-code").value.trim();
  var name = $("#acct-name").value.trim();
  var type = currentType();
  var msg = $("#acct-msg");

  function bad(t) { msg.textContent = t; msg.className = "modal-msg bad"; }

  if (!/^[0-9A-Za-z-]{2,10}$/.test(code)) return bad("Give the account a short code, like 6700.");
  if (accountByCode(code)) return bad("Code " + code + " is already used by " + accountByCode(code).name + ".");
  if (name.length < 2) return bad("Give the account a name.");

  book.accounts.push({ code: code, name: name, type: type });
  book.accounts.sort(function (a, b) { return a.code < b.code ? -1 : 1; });
  markDirty();
  renderAccounts();
  refreshAccountPickers();
  closeAccountModal();
  toast(code + " " + name + " added");
}

$("#btn-new-account").addEventListener("click", openAccountModal);
$("#acct-cancel").addEventListener("click", closeAccountModal);
$("#acct-close").addEventListener("click", closeAccountModal);
$("#acct-save").addEventListener("click", saveAccount);
$("#acct-types").addEventListener("change", function () {
  // Keep the suggested code in the right block while the user has not typed one.
  var cur = $("#acct-code").value.trim();
  var looksSuggested = /^[0-9]{4}$/.test(cur);
  if (looksSuggested) $("#acct-code").value = suggestCode(currentType());
});
$("#acct-name").addEventListener("keydown", function (e) { if (e.key === "Enter") saveAccount(); });
$("#acct-code").addEventListener("keydown", function (e) { if (e.key === "Enter") saveAccount(); });

/* drag and drop */
var drop = $("#drop");
["dragenter", "dragover"].forEach(function (ev) {
  drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add("hot"); });
});
["dragleave", "drop"].forEach(function (ev) {
  drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove("hot"); });
});
drop.addEventListener("drop", function (e) {
  var files = e.dataTransfer && e.dataTransfer.files ? Array.prototype.slice.call(e.dataTransfer.files) : [];
  if (!files.length) return;
  Promise.all(files.map(function (f) {
    if (/\.pdf$/i.test(f.name)) return f.arrayBuffer().then(function (b) { return { name: f.name, data: b }; });
    return f.text().then(function (t) { return { name: f.name, text: t }; });
  })).then(ingestFiles);
});

function pickDocuments() {
  if (!window.ledger) { toast("File access unavailable"); return; }
  window.ledger.pickDocuments().then(function (items) {
    if (!items || !items.length) return;
    ingestFiles(items.map(function (i) { return { name: i.name, data: i.data }; }));
  });
}

/* worked example */
var DEMO_DOCS = [
  {
    name: "harbourside-freight-INV-4471.pdf",
    text: "TAX INVOICE\nInvoice No: INV-4471\nInvoice Date: 14 November 2026\nBilled by: Harbourside Freight Services\nBill To: My Company\nDescription: Port drayage and delivery, October 2026\nSub-total 48,200.00\nGST 8,676.00\nTotal amount due 56,876.00\nTerms: Net 30"
  },
  {
    name: "northwind-software-INV-2210.pdf",
    text: "TAX INVOICE\nInvoice No: INV-2210\nInvoice Date: 2 November 2026\nBilled by: Northwind Cloud Hosting\nBill To: My Company\nDescription: Annual software subscription and hosting\nSub-total 24,000.00\nGST 4,320.00\nTotal amount due 28,320.00"
  },
  {
    name: "acme-retail-sales-INV-0091.pdf",
    text: "TAX INVOICE\nInvoice No: INV-0091\nInvoice Date: 20 November 2026\nBilled by: My Company\nBill To: Acme Retail Partners\nDescription: Consulting services rendered November 2026\nSub-total 180,000.00\nGST 32,400.00\nTotal amount due 212,400.00"
  }
];

$("#drop-demo").addEventListener("click", function () {
  DEMO_DOCS.forEach(function (d) {
    var doc = classifyDocument(d.name, d.text);
    if (/acme-retail-sales/.test(d.name)) doc.direction = "sale";
    book.documents.push(doc);
  });
  markDirty();
  renderDocuments();
  toast("Three documents read — check the entries, then post them");
});

/* menus from the main process */
if (window.ledger) {
  window.ledger.on("menu:new", function () {
    confirmThen(function () {
      book = newBook();
      window.ledger.newBook();
      dirty = false;
      syncCompanyFields();
      refreshAccountPickers();
      setView("overview");
      paintSaveState();
      toast("New book");
    });
  });
  window.ledger.on("menu:open", function () {
    confirmThen(function () {
      window.ledger.openBook().then(function (r) {
        if (r.ok) { loadBookJson(r.json); toast("Book opened"); }
        else if (!r.canceled) toast("Could not open: " + (r.error || "unknown error"));
      });
    });
  });
  window.ledger.on("menu:save", function () { doSave(false); });
  window.ledger.on("menu:saveAs", function () { doSave(true); });
  window.ledger.on("menu:import", pickDocuments);
  window.ledger.on("menu:export", function () {
    window.ledger.exportCsv("reports.csv", reportsCsv());
  });
  window.ledger.on("menu:view", function (v) { setView(v); });
  window.ledger.on("app:before-close", function () {
    if (!dirty) { window.ledger.reallyClose(); return; }
    window.ledger.confirmDiscard("This book has unsaved changes.").then(function (choice) {
      if (choice === "cancel") return;
      if (choice === "save") { doSave(false).then(function (ok) { if (ok) window.ledger.reallyClose(); }); return; }
      window.ledger.reallyClose();
    });
  });
}

/* ------------------------------------------------------------------ boot */
(function boot() {
  $("#rep-to").value = today();
  syncCompanyFields();
  refreshAccountPickers();

  if (window.ledger) {
    window.ledger.loadAutosave().then(function (r) {
      if (r && r.ok && r.json) {
        try {
          var b = JSON.parse(r.json);
          if (b && b.journal && (b.journal.length || b.documents && b.documents.length)) {
            book = b;
            if (!book.documents) book.documents = [];
            syncCompanyFields();
            refreshAccountPickers();
          }
        } catch (e) { /* start fresh */ }
      }
      setView("overview");
      paintSaveState();
    });
  } else {
    setView("overview");
    paintSaveState();
  }
})();
