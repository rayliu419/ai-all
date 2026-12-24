# Vendored Prism

Code highlighting for the layer 3 system pages that contain code blocks.

- Prism version: 1.29.0
- Source: https://cdn.jsdelivr.net/npm/prismjs@1.29.0/
- Files:
  - `prism.js` — Prism core plus the default languages; used with `data-manual`.
  - `prism-java.min.js` — Java grammar.
  - `prism-sql.min.js` — SQL grammar for MySQL pages.
  - `prism.css` — token colors adapted to the `storage-internal` palette.
  - `LICENSE` — Prism's MIT license.
- Used by: `../../systems/standalone/simpledb.html` (Java) and `../../systems/standalone/mysql.html` (SQL).

Pages load the scripts locally and call `Prism.highlightAll()` after the needed grammar is registered. This avoids a CDN dependency for the static reading pages.
