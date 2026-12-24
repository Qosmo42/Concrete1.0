# Contributing to Fraude (Anthropic Wall of Shame)

Fraude is a bilingual, source-grounded public evidence archive. The repository keeps one canonical dataset at `data/threads.json`; the deployed app imports that file directly and mirrors it at `public/data/threads.json`.

## Submit an item

Open one of the structured GitHub Issue templates:

- **Primary evidence** for court filings, official notices, policy pages, and other original documents.
- **Community report** for public personal experiences, account bans, research blocks, and developer feedback.

Provide the date and a short summary. Include a public HTTPS original for primary evidence and a source link for secondhand reports. Firsthand reports can start with a redacted screenshot instead. Remove private information **before** uploading. Public Issues are intake only, not automatic publication.

一手原件请附原始链接和定位，转述请附原帖。亲历反馈可先交脱敏截图。Issue 公开，上传前请先脱敏。提交不等于收录。

For any addition via PR, reference the intake Issue or include equivalent source information in the PR. A maintainer should verify the source, consent to publication, date, and whether the proposed claim is supported. A public Issue containing a redacted firsthand account may serve as the community source if the contributor agrees. Do not treat it as independent confirmation. A screenshot alone is not a primary source URL.

Keep stable IDs and exhibit numbers. The `starred` field marks editorial picks, not verification. Copy the updated dataset with `cp data/threads.json public/data/threads.json` before running checks.

## Review and sync

Maintainers verify the source, bilingual fields, attachment paths, and links. Accepted changes are merged through a pull request that updates `data/threads.json` and, when needed, `public/evidence/`. Every push to `main` runs `npm run verify`, builds the Vite app, and deploys `dist/` to GitHub Pages.

## Local checks

```bash
npm ci
npm run verify
npm run build
```
