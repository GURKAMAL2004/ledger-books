/* Exercises the real engine in renderer/app.js against a stub DOM.
   Run with: node tools/test-engine.js   */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

function stubEl() {
  const e = {
    style: {}, dataset: {}, classList: {
      add() {}, remove() {}, toggle() {}, contains() { return false; }
    },
    children: [], textContent: "", value: "", hidden: false, disabled: false,
    appendChild(c) { this.children.push(c); return c; },
    addEventListener() {}, removeEventListener() {}, focus() {},
    querySelector() { return stubEl(); }, querySelectorAll() { return []; },
    setAttribute() {}, remove() {}
  };
  return e;
}

const sandbox = {
  console,
  setTimeout, clearTimeout, setInterval, clearInterval,
  document: {
    querySelector: () => stubEl(),
    querySelectorAll: () => [],
    createElement: () => stubEl(),
    createTextNode: (t) => ({ nodeValue: String(t), textContent: String(t) }),
    addEventListener: () => {}
  },
  window: {}          // no window.ledger, no pdfjsLib -> offline boot path
};
sandbox.window.document = sandbox.document;
sandbox.globalThis = sandbox;

const code = fs.readFileSync(path.join(__dirname, "..", "renderer", "app.js"), "utf8");
vm.createContext(sandbox);
vm.runInContext(code, sandbox, { filename: "app.js" });

/* ------------------------------------------------------------------ */
let pass = 0, fail = 0;
function is(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) { pass++; console.log("  ok   " + label); }
  else { fail++; console.log("  FAIL " + label + "\n         expected " + JSON.stringify(expected) + "\n         got      " + JSON.stringify(actual)); }
}
function section(s) { console.log("\n" + s); }

const S = sandbox;

/* ---- money ---- */
section("Money is exact integer minor units");
is("parseMoney('1,234.56')", S.parseMoney("1,234.56"), 123456);
is("parseMoney('48,200.00')", S.parseMoney("48,200.00"), 4820000);
is("parseMoney('0.1')", S.parseMoney("0.1"), 10);
is("parseMoney('₹ 8,676')", S.parseMoney("₹ 8,676"), 867600);
is("parseMoney('')", S.parseMoney(""), 0);
is("fmt(123456)", S.fmt(123456), "1,234.56");
is("fmt(-5000)", S.fmt(-5000), "(50.00)");
is("fmt(0,true) is blank", S.fmt(0, true), "");

// the classic float trap: 0.1 + 0.2
is("0.1 + 0.2 === 0.30 exactly", S.parseMoney("0.1") + S.parseMoney("0.2"), S.parseMoney("0.30"));

/* ---- validation ---- */
section("An entry cannot post unless it balances");
S.book = S.newBook();
const unbalanced = { date: "2026-11-14", memo: "x", lines: [
  { account: "6400", debit: 100000, credit: 0 },
  { account: "2000", debit: 0, credit: 90000 }
]};
is("unbalanced entry is rejected", /Out of balance by/.test(S.validateEntry(unbalanced)), true);

const oneSided = { date: "2026-11-14", memo: "x", lines: [
  { account: "6400", debit: 100000, credit: 0 }
]};
is("single-line entry is rejected", /at least two lines/.test(S.validateEntry(oneSided)), true);

const bothSides = { date: "2026-11-14", memo: "x", lines: [
  { account: "6400", debit: 100000, credit: 5000 },
  { account: "2000", debit: 0, credit: 95000 }
]};
is("debit and credit on one line is rejected", /either a debit or a credit/.test(S.validateEntry(bothSides)), true);

const negative = { date: "2026-11-14", memo: "x", lines: [
  { account: "6400", debit: -100000, credit: 0 },
  { account: "2000", debit: 0, credit: -100000 }
]};
is("negative amounts are rejected", /cannot be negative/.test(S.validateEntry(negative)), true);

const badAccount = { date: "2026-11-14", memo: "x", lines: [
  { account: "9999", debit: 100000, credit: 0 },
  { account: "2000", debit: 0, credit: 100000 }
]};
is("unknown account is rejected", /no valid account/.test(S.validateEntry(badAccount)), true);

const good = { id: "je-1", date: "2026-11-14", memo: "Freight bill", ref: "INV-4471", lines: [
  { account: "6400", debit: 4820000, credit: 0 },
  { account: "1300", debit: 867600, credit: 0 },
  { account: "2000", debit: 0, credit: 5687600 }
]};
is("balanced entry passes", S.validateEntry(good), null);

/* ---- a real set of books ---- */
section("Reports off a real set of books");
S.book = S.newBook();
S.book.journal = [
  // owner puts in capital
  { id: "je-0", date: "2026-10-01", memo: "Opening capital", ref: "", lines: [
    { account: "1000", debit: 50000000, credit: 0 },
    { account: "3000", debit: 0, credit: 50000000 }
  ]},
  // purchase bill: freight 48,200 + 8,676 tax = 56,876
  good,
  // sales invoice: 180,000 + 32,400 tax = 212,400
  { id: "je-2", date: "2026-11-20", memo: "Consulting", ref: "INV-0091", lines: [
    { account: "1100", debit: 21240000, credit: 0 },
    { account: "4000", debit: 0, credit: 18000000 },
    { account: "2100", debit: 0, credit: 3240000 }
  ]},
  // pay the freight bill
  { id: "je-3", date: "2026-11-30", memo: "Paid Harbourside", ref: "", lines: [
    { account: "2000", debit: 5687600, credit: 0 },
    { account: "1000", debit: 0, credit: 5687600 }
  ]}
];

const tb = S.trialBalance(null);
is("trial balance balances", tb.balanced, true);
is("total debits equal total credits", tb.totalDebit, tb.totalCredit);

const pl = S.profitAndLoss(null, null);
is("total income = 180,000.00", S.fmt(pl.totalIncome), "180,000.00");
is("total expenses = 48,200.00", S.fmt(pl.totalExpense), "48,200.00");
is("profit = 131,800.00", S.fmt(pl.net), "131,800.00");

const bs = S.balanceSheet(null);
is("balance sheet difference is exactly zero", bs.difference, 0);
is("assets = L + E", bs.totalAssets, bs.totalLiabilities + bs.totalEquity);

// cash: 500,000 in, 56,876 out
is("cash at bank = 443,124.00", S.fmt(S.balances(null)["1000"]), "443,124.00");
// payable fully settled
is("accounts payable cleared to zero", S.balances(null)["2000"] || 0, 0);
// tax payable is a credit balance -> negative in debit-positive terms
is("tax payable = 32,400.00 credit", S.fmt(-(S.balances(null)["2100"])), "32,400.00");

/* ---- period filtering ---- */
section("Date filters");
const plNov = S.profitAndLoss("2026-11-01", "2026-11-30");
is("November profit = 131,800.00", S.fmt(plNov.net), "131,800.00");
const plOct = S.profitAndLoss("2026-10-01", "2026-10-31");
is("October profit = 0.00 (capital is not income)", S.fmt(plOct.net), "0.00");
const bsOct = S.balanceSheet("2026-10-31");
is("balance sheet at 31 Oct still balances", bsOct.difference, 0);
is("assets at 31 Oct = 500,000.00", S.fmt(bsOct.totalAssets), "500,000.00");

/* ---- document parsing ---- */
section("Invoice parsing");
S.book.company.name = "My Company";
const doc = S.classifyDocument("inv.pdf",
  "TAX INVOICE\nInvoice No: INV-4471\nInvoice Date: 14 November 2026\n" +
  "Billed by: Harbourside Freight Services\nBill To: My Company\n" +
  "Description: Port drayage and delivery, October 2026\n" +
  "Sub-total 48,200.00\nGST 8,676.00\nTotal amount due 56,876.00");
is("invoice number read", doc.number, "INV-4471");
is("date read", doc.date, "2026-11-14");
is("net read", S.fmt(doc.net), "48,200.00");
is("tax read", S.fmt(doc.tax), "8,676.00");
is("total read", S.fmt(doc.total), "56,876.00");
is("net + tax === total", doc.net + doc.tax, doc.total);
is("expense account guessed as freight", doc.expenseCode, "6400");

const draft = S.draftFor(doc);
is("drafted entry balances", S.validateEntry(draft), null);
const dt = S.entryTotals(draft);
is("drafted debits === credits", dt.debit, dt.credit);

// On a purchase the other party is the supplier; on a sale it is the customer.
is("purchase party is the supplier", S.partyFor(doc), "Harbourside Freight Services");

const saleDoc = S.classifyDocument("sale.pdf",
  "TAX INVOICE\nInvoice Date: 20 November 2026\n" +
  "Billed by: My Company\nBill To: Acme Retail Partners\n" +
  "Consulting services\nSub-total 180,000.00\nGST 32,400.00\nTotal amount due 212,400.00");
saleDoc.direction = "sale";
is("sale party is the customer", S.partyFor(saleDoc), "Acme Retail Partners");
saleDoc.direction = "purchase";
is("flipping direction flips the party", S.partyFor(saleDoc), "My Company");

const capDoc = S.classifyDocument("cap.pdf",
  "TAX INVOICE\nInvoice Date: 2 November 2026\n" +
  "Billed by: Northwind Cloud Hosting\nBill To: My Company\n" +
  "Annual software subscription\nSub-total 24,000.00\nGST 4,320.00\nTotal amount due 28,320.00");
is("'Billed by:' is matched case-insensitively", capDoc.vendor, "Northwind Cloud Hosting");
is("'Bill To:' is captured separately", capDoc.billTo, "My Company");

// Account type singulars must be spelled out, not s-stripped.
is("liability singular", S.TYPE_ONE.liability, "Liability");
is("asset singular", S.TYPE_ONE.asset, "Asset");
is("expense singular", S.TYPE_ONE.expense, "Expense");

const swDoc = S.classifyDocument("sw.pdf",
  "TAX INVOICE\nInvoice Date: 2 November 2026\nAnnual software subscription and hosting\n" +
  "Sub-total 24,000.00\nGST 4,320.00\nTotal amount due 28,320.00");
is("software expense account guessed", swDoc.expenseCode, "6500");

/* ------------------------------------------------------------------ */
console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
