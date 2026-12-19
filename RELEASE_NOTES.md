Double-entry bookkeeping for Windows that reads your invoices and drafts the journal
entries for you. Everything runs on your own machine — the app makes no network requests
at all and works with the connection switched off.

## Download

| File | Size | |
|---|---|---|
| `LEDGER Books Setup 1.0.0.exe` | 78 MB | Normal Windows installer |
| `LEDGER Books 1.0.0.appx` | 114 MB | MSIX package, for sideloading or Store submission |

The installer is not code-signed, so Windows SmartScreen will show
*"Windows protected your PC"* on first run. Click **More info → Run anyway**.

## What it does

- **Reads invoices offline.** Drop in a PDF and it pulls the date, document number,
  counterparty, net, tax and total using a bundled copy of pdf.js, then guesses the
  expense account from the description and proposes a balanced entry:
  `Dr Freight 48,200 / Dr Input tax 8,676 / Cr Payables 56,876`. Nothing posts until
  you press the button.
- **Will not let you post a broken entry.** Debits must equal credits exactly; the
  Post button stays disabled and shows the amount you are out by.
- **Reports** — trial balance, profit and loss, balance sheet, and a general ledger
  per account with a running balance. All recomputed from the journal every time they
  are opened, so no stored total can drift away from the entries behind it.
- **Your books are a plain `.ledger` JSON file** wherever you choose to put it, plus
  an autosave in your own user profile.
- **CSV export** of the journal and of every report.

## Why the arithmetic holds

Money is stored as **integer minor units** (paise/cents) everywhere. No amount ever
touches a floating-point number, so nothing drifts by a rounding cent — there is a test
asserting that `0.1 + 0.2` equals exactly `0.30`.

The balance sheet reports `Assets − (Liabilities + Equity)` and expects zero. Since
`Assets + Expenses = Liabilities + Equity + Income` holds for any balanced set of
entries, a non-zero difference can only mean the file was edited outside the app — and
the app says so rather than hiding it.

## Verification

- 39 engine unit tests (`npm test`) — money handling, entry validation, reports, invoice parsing
- A headless renderer smoke test (`npm run smoke`) that boots the real page, parses three
  invoices, posts them and asserts the books balance
- The packaged binary is launch-tested

## Not a licensed accountant

This is bookkeeping software. It enforces double-entry discipline and arithmetic, nothing
more. Have a qualified professional review anything that goes to a tax authority.
