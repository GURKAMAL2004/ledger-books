# Launch copy

Everything here is written and ready to paste. I cannot post any of it for you — these
platforms need your account, and posting as you would be astroturfing besides. What I can
tell you is which of these is worth your time, and in what order.

**The honest read:** the two blog posts will do more for you than the app announcement.
Nobody shares "I built an accounting app." People do share "here is a bug that would have
filed every invoice in the wrong tax period." Lead with the writing; the app is the footer.

---

## 1. Hacker News — best single shot

Submit **the blog post**, not the app. As a plain link submission, not a Show HN.

**Title** (HN rewards plain and specific; no emoji, no "I built"):
```
The one-line bug that would have filed every invoice in the wrong month
```
**URL:** `https://gurkamal2004.github.io/ledger-books/blog/wrong-month.html`

Submit Tue–Thu, around 14:00–16:00 UTC. Then leave one comment giving the context:

> Author here. This came out of building a small offline bookkeeping app. What unsettled me
> wasn't the off-by-one — it's that every integrity check in the system still passed. The
> trial balance tied, the balance sheet balanced, double-entry validated. A balanced entry
> posted on the wrong date is still a balanced entry, so nothing anywhere could tell me the
> figures were sitting in the wrong quarter. Curious whether others have hit the same class
> of bug — correct arithmetic, wrong period.

Do not post both articles. If this one sinks, `money-is-not-a-number.html` is the second
shot, a few weeks later.

---

## 2. Cross-post the blog, with canonical links

Free, permanent, and it compounds. Post the full text on **dev.to** and **Hashnode**, and
set the canonical URL to the GitHub Pages original so you keep the SEO:

- dev.to → New post → ⚙ → "Canonical URL"
- Hashnode → Post settings → "Original article URL"

Tags: `javascript`, `webdev`, `programming`, `electron`, `datetime`

---

## 3. Reddit — read each rule page first

Most of these ban self-promotion outright or require a ratio. Submit the **article**, and
only mention the app if someone asks.

| Subreddit | Angle | Risk |
|---|---|---|
| r/programming | the date bug post | strict; article only, never the app |
| r/javascript | the money/integers post | fine if framed as a technique |
| r/webdev | either post | fine |
| r/india, r/IndiaTax | offline GST bookkeeping, no subscription | self-promo rules vary, check |
| r/smallbusiness | "I got tired of subscription bookkeeping" | must read their promo rule |
| ~~r/opensource~~ | **don't** | the repo has no LICENSE file, so it is all-rights-reserved, not open source. Posting it there invites a correction, fairly. Only post here if you add an OSS licence |
| r/electronjs | building a desktop app offline | fine |

Never post the same text to several subs the same day. Reddit's spam filter catches it and
shadow-removes all of them.

---

## 4. Product Hunt — one shot, so wait

Do **not** launch until the Microsoft Store listing is live. Half your PH traffic will bounce
off an unsigned-installer SmartScreen warning.

**Tagline (60 char max):**
```
Bookkeeping that reads your invoices, fully offline
```

**Description:**
> LEDGER Books is desktop bookkeeping for Windows. Drop in a PDF invoice and it reads the
> date, number, party, net, tax and total on your own machine, then drafts a balanced journal
> entry for you to review and post.
>
> No account, no sync, no subscription. Your books are a plain file on your own disk, and the
> app makes no network requests at all.

**First comment (post it yourself, immediately):**
> I built this because every bookkeeping tool I tried wanted a monthly fee and a copy of my
> financial records on someone else's server. This one has no network code in it at all — you
> can check, the source is public.
>
> Two things I'd flag honestly: it can't read scanned invoices (no OCR — a photo of a bill has
> no text layer, and it tells you rather than guessing), and the expense account it picks is a
> keyword guess you should look at before posting.
>
> Happy to answer anything about the double-entry engine.

Launch Tuesday–Thursday, 00:01 Pacific.

---

## 5. Instagram — for the LEDGER landing page

The feed does not click links, so this feeds the DM mechanic, not downloads.

**Reel, 20 seconds, screen recording:**
1. (0–3s) A messy folder of invoice PDFs. Caption: *"47 invoices. One evening."*
2. (3–9s) Drag them in. Entries appear. Caption: *"It reads them and writes the entries."*
3. (9–14s) Show the Post button disabled, out-of-balance figure in red. Caption: *"It won't let you post one that doesn't balance."*
4. (14–20s) Reports view, balance sheet, difference 0.00. Caption: *"Offline. No subscription. Your file."*

**Caption:**
> Built a bookkeeping app that reads your invoices and writes the journal entries for you.
>
> It runs entirely on your own computer — no account, no cloud, no monthly fee. And it
> physically won't let you post an entry where debits don't equal credits.
>
> Comment LEDGER and I'll send it to you.
>
> #bookkeeping #accounting #smallbusiness #gst #tally #accountingsoftware #buildinpublic

Hooks that work better than "I built an app": the mess at the start, and the refusal in the
middle. Show the software saying *no* to you — that is the memorable second.

---

## 6. Where not to bother yet

- **Twitter/X** without an existing following does nothing for a Windows desktop app.
- **Paid ads** before you know whether anyone converts is just buying data expensively.
- **Press/journalists** will not cover a v1.0 from an unknown developer. Come back at v2 with
  usage numbers.

---

## The realistic shape of this

A good HN front page is a few thousand visitors in a day and then nothing. AlternativeTo and
the Microsoft Store are slow and compound. The blog posts keep pulling search traffic for
years, because "toISOString wrong date" is a thing people will keep googling.

So: publish the posts, submit one to HN, get the Store listing up, list on AlternativeTo,
and then keep shipping. There is no single action that makes software famous. There is a
steady one that makes it findable.
