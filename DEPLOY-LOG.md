# 部署紀錄（line-calendar）

## v1.0.0 首次上線 — 2026-12-21 03:00 台北時間（2026-12-20 11:00 美西）

- **核准來源**：Isaiah 同意「外部額度開發＋Grok 協調與一路部署上線」
- **開發**：Antigravity CLI（`agy` 1.5.31，模型 gemini-4-neon-high，外部額度）依規格實作；協調、建置、部署由 Ibo 執行
- **正式網址**：https://line-calendar.pages.dev/
- **LIFF 入口**：https://liff.line.me/2012412693-gxXVcDPK
- **LIFF 設定**：Channel 2012412693、名稱「活動行事曆平台」、Size full、Scopes openid / profile / chat_message.write、moduleMode false、botPrompt none、permanentLinkPattern concat（與 line-read-together 相同格式）
- **D1**：line-calendar-db `926aee1d-0467-44c6-bd08-6e18da031873`，已套用 migrations/0001_init.sql（people、events、covers、rsvps、sessions、handoffs、admins、user_prefs、gcal_links）
- **Pages 綁定（production，wrangler pages download config 確認）**：D1 `DB` → line-calendar-db；Workers AI `AI`；var LINE_CHANNEL_ID=2012412693
- **Production Deployment ID**：`739b15f0-8994-4c13-a2a1-a68cd0dfb15d`（填入 LIFF ID 後）
- **回滾目標**：`87e2fa29-62a0-45d9-897f-21df796bc002`（第一次部署，LIFF ID 尚未填入）
- **Google OAuth Client ID**：尚未填入（`src/app.js` 的 `GOOGLE_CLIENT_ID = ''`）。需從 GCP 專案 leafy-byte-23zd3 的「Auth → Clients」取得後填入、`sh build.sh` 並重新部署。未填時 Google 日曆直接寫入功能顯示尚未設定，免授權的「Google 日曆連結」與 /ics 仍可用。
- **測試**：`npm test` 24/24 通過；gitleaks 無外洩
- **線上實測**：/ 200、/?demo 200（中文 demo 正常、無 JS 錯誤）、GET /api 200、POST /api 未登入回「缺少登入資訊」、/ics 400（缺 e）、/ics?e=abc 404、/cover 302 預設圖、/app-manifest 200
- **沒驗證的項目**：LINE 內實際登入、LIFF 圖卡發送、Workers AI 線上辨識、Google 日曆 OAuth（待 Client ID）、Share target picker 是否在 channel 層級開啟（LIFF Server API 不回傳此設定）

## v1.0.1 填入 Google OAuth Client ID — 2026-12-21 03:08 台北時間（2026-12-20 11:08 美西）

- **變更**：`src/app.js` 的 `GOOGLE_CLIENT_ID` 填入 GCP 專案 leafy-byte-23zd3 的 Web OAuth Client ID `621805463743-3sfeujr6gs6rghdpt8l6c91qo4jk5ikh.apps.googleusercontent.com`；版本升為 v1.0.1（`scripts/bump-version.sh patch`，sw 快取 `linecal-v1.0.1`），`sh build.sh` 重新產生 index.html 與 functions/api.js、functions/ics.js
- **部署指令**：`wrangler pages deploy . --project-name line-calendar --branch main`（functions/ 由 wrangler 編成 Functions bundle 一併上傳）
- **Production Deployment ID**：`602ff117-53c2-40a4-b44e-dae1f3b66be3`
- **回滾目標**：`739b15f0-8994-4c13-a2a1-a68cd0dfb15d`（v1.0.0）
- **測試**：`npm test` 24/24 通過；gitleaks 無外洩
- **線上實測**：首頁 HTML 含 Google Client ID 與 LIFF ID `2012412693-gxXVcDPK`；version.json 為 v1.0.1；/ 200、GET /api 200、/app-manifest 200、/ics 400（缺 e，正常）
- **沒驗證的項目**：Google 日曆 OAuth 實際授權流程（需使用者在瀏覽器登入 Google）

## v1.1.0 圖卡轉傳按鈕 — 2026-12-22 15:06 台北時間

- **核准來源**：Isaiah 於聊天中指示「push 並部署到 Cloudflare Pages」
- **變更**：`src/shared.js` 三張 Flex 圖卡（邀請卡、名單卡、提醒卡）底部新增「↗ 轉傳給其他群組或朋友」（英文「↗ Forward to Others」）按鈕，連結分別帶 `&share=invite`／`&share=roster`／`&share=remind`；`src/app.js` 在 `loadEvent` 偵測 `?share=` 時移除參數並直接呼叫 `pickFlex(...)` 開啟 LINE shareTargetPicker；`tests/flex.test.js` 新增驗證；版本升為 v1.1.0（`scripts/bump-version.sh`）
- **commit**：`1c791d7`（已 push 到 origin/main）
- **部署指令**：`wrangler pages deploy . --project-name line-calendar --branch main`
- **Production Deployment ID**：`3590ba14-a264-405d-9c6b-47599bcd5dc9`（https://3590ba14.line-calendar.pages.dev）
- **回滾目標**：`602ff117-53c2-40a4-b44e-dae1f3b66be3`（v1.0.1）
- **測試**：`npm test` 25/25 通過；gitleaks 無外洩
- **線上實測**：/ 200、/?demo 200、GET /api 200、/app-manifest 200、/ics 400（缺 e，正常）；version.json 為 v1.1.0；首頁含 1.1.0 更新紀錄與轉傳按鈕程式；sw 快取 linecal-v1.1.0
- **沒驗證的項目**：LINE App 內實際點擊轉傳按鈕並開啟 shareTargetPicker（需在 LINE 內操作）
