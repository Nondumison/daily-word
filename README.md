# Daily Word — prayer, scripture & declarations (offline iPhone web app)

Plain HTML/CSS/JS, no build step. Works offline after the first visit (service worker).

- `content.js` – built-in library (topics, KJV verses, declarations, prayers, devotionals). Edit this to change built-in content.
- `parse.js` – on-device reader for PDF (pdf.js in `vendor/`), .docx and text; turns a document into verses/declarations/prayers/word.
- `app.js` – UI, daily rotation (focus topic rotates daily; newly added content shows first), saved items, streak, Calendar (.ics) reminder, backup.
- `sw.js` – offline cache. **Bump `CACHE` (and `APP_VERSION` in app.js) on every change** so phones pick up the update.

Run locally: `python3 -m http.server 8765` in this folder → http://localhost:8765
Personal details (manager's name, company, salary figure, age) are deliberately left out of `content.js`; import the original files on the phone to get the full personal text (stored only on the device).

## Bible
The Bible tab reads `bible/bsb.json` (Berean Standard Bible) and `bible/kjv.json` (King James), both public domain.
Each file is an array of 66 books → chapters → verses. The service worker keeps them in a separate
`daily-word-bible-v1` cache so app updates don't download them again. BSB is saved on first visit; KJV the first time it's opened.
NKJV, NIV, TPT and Amplified are copyrighted and can't be bundled in full.

## Family copy
`node tools/build-family.js` writes a copy to `../daily-word-family` without Nondu's own prayers and confessions
(the items from her Word documents), keeping Ps L Sifuba's devotionals, scripture and all features.
`edition.js` names each copy and gives it its own storage prefix (`dw.` / `dwf.`) and cache name, so two copies
on one phone never share data. Rebuild and push the family repo after every change here.
