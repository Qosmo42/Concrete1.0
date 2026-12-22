# 港力 HKBarbell — 香港健力選手專屬平台

專為香港健力社群打造的雙語（繁體中文香港用語 / English）Web App (PWA) Monorepo，未來可直接透過 Expo (React Native) 擴展至 iOS & Android 跨平台手機 App。

## 專案架構

- `packages/core`：共用健力計算引擎（IPF GL Points、DOTS、IPF 校準槓片配重、RPE 四向反推、熱身組、比賽試舉策略），附單元測試。
- `packages/i18n`：`zh-HK` 與 `en` 雙語詞庫。
- `apps/web`：Next.js 16 (App Router) + Tailwind CSS + PWA（含離線 Service Worker）。

## 本機開發

```bash
pnpm install
pnpm test:core   # 執行核心計算引擎單元測試
pnpm dev         # 啟動本機開發伺服器
pnpm build       # 生產建置檢查
```

## 一鍵部署到 Vercel（免費公開上線）

1. 將此專案推送至你的 GitHub 倉庫。
2. 登入 [Vercel](https://vercel.com) → **Add New → Project** → 選擇此倉庫。
3. 專案根目錄已內建 `vercel.json`，直接點擊 **Deploy** 即可自動完成 pnpm Monorepo 建置並取得公開 HTTPS 網址。
4. 手機瀏覽器開啟網址後，使用 Safari「加入主畫面」或 Chrome「安裝應用程式」即可離線使用。

## 連接 Supabase 雲端資料庫與 `/admin` 審核後台

1. 到 [Supabase](https://supabase.com) 建立免費專案。
2. 在 **SQL Editor** 執行 `supabase/migrations/202604170001_initial_schema.sql`（建立 `profiles`、`custom_exercises`、`workout_sets`、`gyms`、`gym_ratings`、`gym_favorites` 及完整 RLS 權限規則）。
3. 複製 `.env.example` 為 `apps/web/.env.local`（或在 Vercel Environment Variables 設定）：
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
4. 於主頁註冊並登入你的帳號後，在 Supabase SQL Editor 執行以下 SQL 升級為管理員即可進入 `/admin` 審核場主申請：
   ```sql
   update public.profiles set role = 'admin' where email = 'your-email@example.com';
   ```

