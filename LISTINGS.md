# Where to list LEDGER Books

## Already done

| Channel | Status | Link |
|---|---|---|
| GitHub repo, public | live | https://github.com/GURKAMAL2004/ledger-books |
| GitHub release + binaries | live | https://github.com/GURKAMAL2004/ledger-books/releases/tag/v1.0.0 |
| GitHub topics (15) | live | discoverable under `accounting`, `bookkeeping`, `double-entry-accounting`, … |
| winget manifests | written and **validated** | `winget/manifests/g/GURKAMAL2004/LedgerBooks/1.0.0/` |

## What I could not do, and why

I cannot create accounts for you on Product Hunt, AlternativeTo, Capterra, Softpedia or
anywhere else. Each one needs an email or phone verification, a CAPTCHA, and someone to
accept its terms of service — and that acceptance has to be you, not an agent acting as
you. So everything below is prepared to the point where submitting is copy and paste.

---

## Ready-to-paste copy

**Name:** LEDGER Books

**One line (60 chars):**
`Bookkeeping that reads your invoices, fully offline.`

**Short (160 chars):**
`Double-entry bookkeeping for Windows. Drop in a PDF invoice and it drafts the journal entry. Nothing uploads, and nothing posts unless the books balance.`

**Medium (for directories):**
> LEDGER Books is desktop bookkeeping software for Windows. Drop in a PDF invoice and it
> reads the date, number, counterparty, net, tax and total on your own machine, guesses the
> expense account, and proposes a balanced journal entry for you to review and post.
>
> An entry cannot post unless debits equal credits exactly. Money is held as integer minor
> units, so no amount ever touches a floating-point number. Trial balance, P&L, balance
> sheet and a per-account general ledger are recomputed from the journal every time, so no
> stored total can drift from the entries behind it.
>
> Your books are a plain file on your own disk. The app makes no network requests at all.

**Categories:** Business / Accounting / Finance
**Tags:** accounting, bookkeeping, double-entry, invoice, offline, privacy, small business

---

## Priority order

### 1. Microsoft Store — the one that matters most
**Cost:** $19 one-time. **Why first:** Microsoft signs your package, which removes the
SmartScreen warning that will otherwise scare off most buyers of the raw `.exe`.
Full walkthrough in `README.md`. You must replace four placeholder identity values first.

### 2. winget — free, and the manifests are already written and validated
`winget install LEDGER Books` once accepted. Submit by PR to
<https://github.com/microsoft/winget-pkgs>, copying the `winget/manifests/...` tree into
the same path in your fork.

Be aware: winget review does flag unsigned installers. If it is rejected on that basis,
do the Store submission first — then resubmit pointing at the signed build.

### 3. AlternativeTo — free, and the best long-tail traffic for this category
<https://alternativeto.net/manage-app/>
List it as an alternative to **QuickBooks, Xero, Wave, Zoho Books, Tally** and, for India,
**Vyapar** and **Marg**. People searching "free offline alternative to Tally" is exactly
your buyer. Pick licence *Proprietary*, platform *Windows*.

### 4. Software directories where accounting buyers actually search
Free basic listings, all require a vendor account:
- **Capterra** <https://www.capterra.com/vendors/sign-up>
- **GetApp** and **Software Advice** (same Gartner account as Capterra — one signup covers all three)
- **G2** <https://sell.g2.com/>
- **SourceForge** <https://sourceforge.net/create/> (also mirrors your downloads)

These are slow-burn but they are where someone with a budget looks.

### 5. Windows download sites — free, decent backlinks
- **Softpedia** <https://www.softpedia.com/general/software-submit.shtml>
- **MajorGeeks** <https://www.majorgeeks.com/content/page/submit_software.html>
- **FileHorse**, **Uptodown**, **FileCluster**

### 6. Launch spikes — one shot each, so do them after the Store listing is live
- **Product Hunt** <https://www.producthunt.com/posts/new> — launch Tue–Thu, 00:01 PT
- **Hacker News** — "Show HN: LEDGER Books – offline double-entry bookkeeping that reads your invoices"
- **Indie Hackers** <https://www.indiehackers.com/>
- **Reddit** — r/smallbusiness, r/accounting, r/india and r/IndiaInvestments (the GST angle),
  r/opensource, r/electronjs. Read each subreddit's self-promotion rule first; several ban it outright.

### 7. Curated lists — free PRs, permanent backlinks
- `awesome-selfhosted`, `awesome-electron`, `awesome-privacy`
- `awesome-accounting` and similar niche lists

---

## Before you submit anywhere

1. **Screenshots.** Every directory wants at least one, 1366×768 or larger. Open the app,
   load the worked example, post the entries, and capture the Documents, Journal and
   Reports views.
2. ~~**A privacy policy URL.**~~ Done — live at
   <https://gurkamal2004.github.io/ledger-books/privacy.html>. Paste that into the Store
   submission and into every directory that asks.
3. **Decide the price** before Capterra and G2 — changing it later resets reviews.
4. **Your email is public.** `package.json` and `PRIVACY.md` both carry
   `gkmander7@gmail.com`, and it is now in a public repo. Consider a separate support
   address before the directories index it.

## One note on the licence

The repo is public but carries **no LICENSE file**, which means all rights reserved — people
may read the source, but they have no legal right to redistribute or sell it. That is
deliberate: it keeps the code visible for credibility without giving away the right to
resell. If you later add an open-source licence, that protection goes.
