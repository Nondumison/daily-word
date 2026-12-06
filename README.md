# Daily Word — prayer, scripture & declarations (offline iPhone web app)

Plain HTML/CSS/JS, no build step. Works offline after the first visit (service worker).

- `content.js` – built-in library (topics, KJV verses, declarations, prayers, devotionals). Edit this to change built-in content.
- `parse.js` – on-device reader for PDF (pdf.js in `vendor/`), .docx and text; turns a document into verses/declarations/prayers/word.
- `app.js` – UI, daily rotation (focus topic rotates daily; newly added content shows first), saved items, streak, Calendar (.ics) reminder, backup.
- `sw.js` – offline cache. **Bump `CACHE` (and `APP_VERSION` in app.js) on every change** so phones pick up the update.

Run locally: `python3 -m http.server 8765` in this folder → http://localhost:8765
Personal details (manager's name, company, salary figure, age) are deliberately left out of `content.js`; import the original files on the phone to get the full personal text (stored only on the device).
