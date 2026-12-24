# LINE 活動行事曆平台

在 LINE 裡用白話文、群組聊天紀錄、活動網址或海報截圖快速建立活動，發送精美 LINE Flex 圖卡邀約回覆，並一鍵同步到自己選擇的 Google 日曆（附免授權連結與 `.ics` 下載）。

沿用 LINE Login + LIFF + 個人帳號發圖卡架構（不用官方帳號、不用 Webhook），部署於 Cloudflare Pages + Pages Functions + D1 + Workers AI。

- 預覽模式（不需登入，使用範例資料）：`?demo`（首頁）、`?demo=event`（活動頁與回覆）、`?demo=new`（建立活動與 AI 辨識）、`?demo=edit`（編輯活動）、`?demo=gcal`（Google 日曆設定）、`?demo=admin`（後台管理）、`?demo=mydata`（我的個人資料）、`?demo=guide`（使用教學）、`?demo=install`（安裝到主畫面）；加 `&notour` 跳過導覽。

## 核心功能

1. **白話文字／圖片辨識建立活動**
   - 支援白話文（如「下週六晚上7點半在會所三樓愛筵，邀大專弟兄姊妹 https://meet.google.com/xxx」）、貼上群組聊天紀錄、活動網址，或上傳海報／截圖（前端先縮圖，後端 Workers AI 視覺模型辨識）。
   - 先用前後端共用的中文日期時間規則解析（`src/shared.js`，以 `Asia/Taipei` 為準），再以 Workers AI 補全標題、日期、時間、全天、地點、自動產生 Google 地圖連結、對象、線上會議（Zoom／Google Meet／Microsoft Teams／LINE 會議）、主辦人與備註；沒有 AI 綁定時僅用文字規則亦可運作。
   - 支援一段文字拆成多個活動，預覽清單可逐筆修改、勾選後批次匯入。
2. **選擇連動 Google 日曆**
   - 使用 Google Identity Services（GSI token client）於瀏覽器端取得短期 access token，不在伺服器保存任何 Google token。
   - 列出使用者可寫入的日曆（`owner` / `writer`）供選擇並記住預設（存 D1 `user_prefs`）。
   - 寫入後記錄 Google Event ID（`gcal_links`），再次加入或活動修改後自動更新而非重複建立。
   - LINE 內建瀏覽器不支援 Google OAuth 時，透過一次性交接碼（`handoffs`，15 分鐘有效、取用即作廢）開啟外部瀏覽器完成授權與日曆選擇。
   - 免授權備案：Google 日曆快速新增連結與 `/ics?e=<id>` 標準 VCALENDAR 檔案下載（含 `Asia/Taipei` 時區，Apple／Outlook 通用）。
3. **LINE 圖卡分享與彼此邀約**
   - Flex Message 活動邀請卡、名單卡、提醒卡（依活動 6 色主題配色，卡片連結開 LIFF）。
   - LINE 聊天室中使用 `liff.sendMessages`，外部使用 `liff.shareTargetPicker`；非 LINE 環境提供 Web Share、複製文字與 QR Code（`lib/qrcode-generator.js`）。
   - 受邀者點開後可回覆「參加／待定／不參加」、填寫同行人數與留言、查看名單，並一鍵加入日曆。
   - 首頁提供即將到來、我建立的活動、我回覆的活動；建立者與管理員可編輯、開放／關閉回覆、刪除活動。
4. **平台功能**
   - PWA（`manifest.webmanifest`、`sw.js`、`icons/`、`/app-manifest`、`/cover`）
   - 繁體中文／English 介面切換
   - 我的個人資料（檢視與一鍵刪除個人資料）
   - 後台管理（建立者管理自己活動；平台管理員透過 `ADMIN_LINE_USER_IDS` 或 `admins` 表管理全平台活動與管理員）
   - 使用教學頁與聚焦式導覽

## 開發與測試

```sh
# 建置 index.html、functions/api.js、functions/ics.js
npm run build

# 執行自動化測試（需 Node 22+）
npm test
```

## 檔案結構

- `src/shared.js`：前後端共用純函式（日期時間、白話文與多活動規則解析、線上會議偵測、Google 地圖與日曆範本連結、RFC 5545 ICS 產生、LINE Flex 圖卡建構）
- `src/api.js`：後端 `/api`（由 `build.sh` 合併 `src/shared.js` 產出 `functions/api.js`）
- `src/ics.js`：後端 `/ics?e=<id>`（由 `build.sh` 合併 `src/shared.js` 產出 `functions/ics.js`）
- `functions/cover.js`：活動封面圖 `/cover?e=<id>`
- `functions/app-manifest.js`：單一活動安裝 PWA `/app-manifest?e=<id>&n=<名稱>`
- `src/app.js`、`src/extra.js`、`src/demo.js`、`src/en.js`、`src/style.css`：前端（由 `build.sh` 產出單一 `index.html`）
- `migrations/0001_init.sql`：D1 資料表定義（冪等）
- `tests/`：自動化測試（文字規則解析、API＋記憶體 D1、ICS、Flex Message）

## 環境變數與公開設定

- `wrangler.toml`：`LINE_CHANNEL_ID = "2012412693"`、D1 binding `DB`（`line-calendar-db`，部署前填入 `database_id`）、Workers AI binding `AI`
- Cloudflare Pages 環境變數（選填）：`ADMIN_LINE_USER_IDS`（逗號分隔管理員 LINE userId）、`ALLOWED_ORIGINS`（額外允許的跨站網域）
- 前端公開識別碼（位於 `src/app.js` 最上方）：`LIFF_ID`、`GOOGLE_CLIENT_ID`（留空時 Google 連動顯示「尚未設定」，免授權備案仍可用）
