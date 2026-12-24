# 規則

- `index.html`、`functions/api.js`、`functions/ics.js` 都由 `build.sh` 產生：改 `src/`（`shared.js` 前後端共用解析／ICS／Flex、`api.js` 後端 `/api`、`ics.js` 後端 `/ics`、`app.js` 前端主流程、`extra.js` 後台／Google 日曆／QR／安裝／使用教學、`demo.js` 預覽、`en.js` 英文介面、`style.css`），再執行 `sh build.sh`
- 部署：Cloudflare Pages 專案 `line-calendar`（`wrangler pages deploy .`），D1 資料庫 `line-calendar-db`（binding `DB`），Workers AI binding `AI`
- 版本號 `vX.Y.Z` 顯示在每頁最下面。改版（commit 前）：在 `src/app.js` 的 `CHANGELOG` 最上面加一筆，執行 `sh scripts/bump-version.sh`（新功能）或 `patch`（修正）
- 配色：米白 `#FAF6EE`、紙白 `#FFFDF9`、海軍藍 `#2F3343`、金 `#C49356`，預設主色 `#2B5C8A`（晴空藍）；活動可選 6 色主題，淡雅樸素，不使用十字架或傳統教堂元素
- 測試：`npm test`（或 `/home/box/.local/node22/bin/node --test tests/*.test.js`）
- 預覽：`index.html?demo`、`?demo=event`、`?demo=new`、`?demo=ai`、`?demo=edit`、`?demo=admin`、`?demo=mydata`、`?demo=gcal`、`?demo=guide`、`?demo=install`（加 `&notour` 跳過導覽）
