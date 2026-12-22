---
title: Bin-Truth
emoji:
colorFrom: green
colorTo: gray
sdk: docker
app_port: 3000
pinned: false
---

# Bin-Truth — Your city. The right bin.

An illustrative local waste-sorting demo: photograph an item, answer a relevant local rule question, and inspect the source extract. Use `/?demo=1` for six original demo photographs, including a deliberately blurred sample that demonstrates abstention.

This Space is a **Plan B deployment** of the same frozen repository version. The example municipalities are fictional and the classifier is illustrative; the UI does not present their answers as official municipal guidance. Real model artefacts and source-checked rules must be supplied before a production claim.

Try a demo, try Compare, and read About / Limits. Photos are processed in memory and are not saved. The app uses no accounts, database, analytics SDK or advertising cookies. Host-level access metadata may exist.

Source and technical documentation: [project repository URL to be configured]. Free hosting may sleep; warm the app before recording. The container listens on `$PORT=3000` and exposes `/api/health`.
