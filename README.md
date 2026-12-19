# LEDGER Books

Double-entry bookkeeping for Windows. Reads your invoices, drafts the journal entries,
and will not let an entry post unless debits equal credits.

Books are a plain `.ledger` JSON file on your own disk. The app never touches the network.

**Site:** https://gurkamal2004.github.io/ledger-books/
**Download:** https://github.com/GURKAMAL2004/ledger-books/releases/latest
**Privacy policy:** https://gurkamal2004.github.io/ledger-books/privacy.html

---

## Running it during development

```
npm install
npm run icon      # regenerates build/icon.png
npm test          # 39 engine tests — money, validation, reports, parsing
npm run smoke     # boots the real renderer headlessly and checks it balances
npm start
```

### If the build fails on "Cannot create symbolic link"

electron-builder downloads a code-signing toolchain that contains two macOS
symlinks. Windows refuses to create them unless Developer Mode is on or the
shell is elevated, and the build aborts after four retries.

You do not need the macOS part. Extract the archive once, without it:

```
cd %LOCALAPPDATA%\electron-builder\Cache\winCodeSign
7za x winCodeSign-2.6.0.7z -owinCodeSign-2.6.0 -xr!darwin -y
```

(If you set `ELECTRON_BUILDER_CACHE`, use that path instead. A copy of `7za.exe`
ships at `node_modules/7zip-bin/win/x64/7za.exe`.)

Then rebuild. The alternative is turning on Windows Developer Mode in
Settings → System → For developers, which grants the symlink privilege.

## Building the installer you can sell directly

```
npm run dist
```

Produces `dist/LEDGER Books Setup 1.0.0.exe` — a normal Windows installer with a Start-menu
entry, a desktop shortcut and an uninstaller.

**Expect a SmartScreen warning.** Unsigned installers show "Windows protected your PC" until
the file builds reputation. Two ways out: buy a code-signing certificate (~$200/yr, an OV cert
from Sectigo/DigiCert) and set `CSC_LINK` + `CSC_KEY_PASSWORD` before building, or publish
through the Microsoft Store, which signs the package for you at no extra cost.

---

## Publishing to the Microsoft Store

The Store takes MSIX/APPX packages, not `.exe` installers. `npm run store` builds one — but
four values in `package.json` must match your Partner Center account exactly, or the Store
rejects the upload.

### 1. Get a developer account

Go to <https://partner.microsoft.com/dashboard> and register as an app developer.
One-time fee: **US$19 for an individual**, US$99 for a company. There is no annual renewal.

### 2. Reserve the app name

In Partner Center: **Apps and games → New product → MSIX or PWA app**, then reserve
`LEDGER Books` (or another free name).

### 3. Copy your identity values

With the app selected, open **Product identity**. Partner Center shows three values:

| Partner Center field | Goes into `package.json` → `build.appx` |
|---|---|
| Package/Identity/Name | `identityName` |
| Package/Identity/Publisher | `publisher` (keep the whole `CN=…` string) |
| Package/Properties/PublisherDisplayName | `publisherDisplayName` |

Replace the three `REPLACE…` placeholders with them. They must match character for character.

### 4. Build and upload

```
npm run store
```

Upload the `.appx` from `dist/` under **Packages** in your submission.

### 5. What the Store will also ask for

- **A privacy policy URL.** Required because the app opens user files. A single page saying
  "LEDGER Books stores your books on your own device and transmits nothing" is enough — the
  LEDGER landing page can host it.
- **Age rating questionnaire** — business software, so it is quick.
- **Store listing**: description, at least one screenshot (1366×768 or larger), and the
  category *Business*.
- **Pricing**: free, or set a price. The Store takes 12% of app sales.

Review usually takes 24–72 hours for a first submission.

---

## How the accounting works

- Money is stored as **integer minor units** (paise/cents). The app never does floating-point
  arithmetic on money, so nothing drifts by a rounding cent.
- An entry posts only when debits equal credits exactly. The Post button stays disabled
  otherwise, and the amount it is out by is shown.
- Reports are computed from the journal every time they are opened — there is no stored
  balance that can fall out of step with the entries.
- The balance sheet shows `Assets − (Liabilities + Equity)` and expects zero. Because
  `Assets + Expenses = Liabilities + Equity + Income` holds for any balanced set of entries,
  a non-zero difference means the file was edited outside the app.
- The current-period result is shown as "Result not yet closed to reserves" rather than being
  written into retained earnings, so no closing entry is needed to make the sheet balance.

### Importing documents

A PDF is parsed with a bundled copy of pdf.js, entirely offline. The app pulls the date,
document number, counterparty, net, tax and total, guesses the expense account from the
description, then proposes:

- **Purchase** — Dr expense (net), Dr input tax recoverable (tax), Cr accounts payable (total)
- **Sale** — Dr accounts receivable (total), Cr sales revenue (net), Cr tax payable (tax)

Nothing posts until you press **Post this entry**. Use **Adjust first** to change the accounts,
or **Treat as sale/purchase** if the direction was guessed wrong.

A scanned PDF with no text layer cannot be read; the app says so rather than inventing figures.

---

## Not a licensed accountant

This is bookkeeping software. It enforces double-entry discipline and arithmetic, nothing more.
Have a qualified professional review anything that goes to a tax authority.
