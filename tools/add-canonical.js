/* Adds a self-referencing canonical and og:url to each published page.
   Run once: node tools/add-canonical.js   */
const fs = require("fs");
const path = require("path");

const BASE = "https://gurkamal2004.github.io/ledger-books/";
const PAGES = {
  "docs/index.html": "",
  "docs/privacy.html": "privacy.html",
  "docs/blog/index.html": "blog/",
  "docs/blog/wrong-month.html": "blog/wrong-month.html",
  "docs/blog/money-is-not-a-number.html": "blog/money-is-not-a-number.html"
};

let changed = 0;
for (const [file, suffix] of Object.entries(PAGES)) {
  const p = path.join(__dirname, "..", file);
  let html = fs.readFileSync(p, "utf8");
  const url = BASE + suffix;

  if (/rel="canonical"/i.test(html)) {
    console.log("  skip (already has canonical) " + file);
    continue;
  }

  const tags =
    '<link rel="canonical" href="' + url + '">\n' +
    '<meta property="og:url" content="' + url + '">\n';

  // Insert before the first preconnect, which every page has in <head>.
  const anchor = '<link rel="preconnect"';
  const at = html.indexOf(anchor);
  if (at === -1) { console.log("  FAILED (no anchor) " + file); continue; }

  html = html.slice(0, at) + tags + html.slice(at);
  fs.writeFileSync(p, html);
  console.log("  added  " + file + "  ->  " + url);
  changed++;
}
console.log(changed + " file(s) updated");
