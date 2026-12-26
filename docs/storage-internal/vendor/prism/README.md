# Vendored Prism

Code highlighting for the layer 3 system pages that contain code blocks.

- Prism version: 1.29.0
- Source: https://cdn.jsdelivr.net/npm/prismjs@1.29.0/
- Files:
  - `prism.js` — Prism core plus the default languages; used with `data-manual`.
  - `prism-java.min.js` — Java grammar.
  - `prism-sql.min.js` — SQL grammar for MySQL pages.
  - `prism-c.min.js` — C grammar, dependency of the C++ grammar and used for Nginx source snippets.
  - `prism-cpp.min.js` — C++ grammar for LevelDB pages.
  - `prism-nginx.min.js` — Nginx configuration grammar.
  - `prism-bash.min.js` — shell grammar for signal and reload commands.
  - `prism-json.min.js` — JSON grammar for RocketMQ / Kafka consumer offset example.
  - `prism.css` — token colors adapted to the `storage-internal` palette.
  - `LICENSE` — Prism's MIT license.
- Used by: `../../systems/standalone/simpledb.html` (Java), `../../systems/standalone/mysql.html` (SQL), `../../systems/standalone/leveldb.html` (C++), `../../systems/standalone/nginx.html` (C, Nginx config, Bash), and `../../systems/distributed/log-stream/rocketmq-kafka.html` (JSON).

Pages load the scripts locally and call `Prism.highlightAll()` after the needed grammar is registered. This avoids a CDN dependency for the static reading pages.
