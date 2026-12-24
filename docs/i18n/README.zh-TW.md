<div align="center">

<img src="../../icons/icon128.png" width="96" alt="Click Recorder">

# Click Recorder: Auto Clicker

錄製你在瀏覽器中的操作並重播：點擊、輸入、選單、彈出視窗和頁面切換，保留你的節奏。免費、開源、重視隱私。

[English](../../README.md) · [العربية](README.ar.md) · [简体中文](README.zh-CN.md) · **繁體中文** · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Português](README.pt-BR.md) · [Русский](README.ru.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [हिन्दी](README.hi.md) · [বাংলা](README.bn.md) · [Bahasa Indonesia](README.id.md) · [Türkçe](README.tr.md) · [Italiano](README.it.md) · [Tiếng Việt](README.vi.md) · [Polski](README.pl.md) · [Українська](README.uk.md) · [Nederlands](README.nl.md) · [فارسی](README.fa.md) · [اردو](README.ur.md) · [ไทย](README.th.md) · [Kiswahili](README.sw.md)

</div>

<div dir="ltr">

> 這是翻譯版本。[英文 README](../../README.md) 包含所有細節。

<img src="../hero.png" alt="Click Recorder" width="100%">

## 功能

- 錄製單擊、雙擊、右鍵、輸入、下拉選單和頁面切換，並保留真實的時間間隔。
- 會等待選單和對話框出現，並依文字尋找按鈕，即使頁面改變也能運作。
- 重新整理頁面或前往其他網站後，錄製和重播都會繼續。
- 頁面上的狀態列附有停止按鈕，也可以使用快捷鍵 `Alt+Shift+R` 和 `Alt+Shift+P`。
- 循環（指定次數或無限）、速度、固定間隔、隨機「擬人」時間、倒數計時、時間限制。
- 步驟編輯器、具名設定檔，以及 .json 檔案匯入 / 匯出。
- **Beta** · 任何 AI 都能幫你撰寫錄製內容，MCP 伺服器還能讓 AI 應用程式直接產生檔案。
- 隱私：不需帳號、不追蹤、不發出任何網路請求，從不記錄密碼。
- 可在側邊欄中開啟，並能在背景分頁和最小化的視窗中繼續重播。

## 安裝

1. 從[最新版本](https://github.com/nourddinak/auto-clicker-extension/releases/latest)下載 .zip 並解壓縮。
2. 開啟 `chrome://extensions`，啟用「開發人員模式」。
3. 點選「載入未封裝項目」，選擇解壓縮後的資料夾。
4. 重新整理你要使用它的分頁。

## 使用方式

1. 按 **● Record**（或 `Alt+Shift+R`），然後完成你的操作。
2. 按頁面底部狀態列上的 **■ Stop recording**。
3. 按 **▶ Play**（或 `Alt+Shift+P`）。隨時可用 **■ Stop** 或 Esc 停止。
4. 在 **Profiles** 中儲存以便日後使用。

## 讓 AI 撰寫錄製內容 (beta)

彈出視窗 → **AI** → **Copy AI instructions**，貼給任何 AI 並描述任務。將它的回答存成 .json 檔案，再到 **Profiles** 匯入。開發者也可以連接 MCP 伺服器：請見[英文 README](../../README.md#-let-an-ai-write-a-recording-beta)。

## 隱私

唯一的權限是 `storage`。任何資料都不會離開你的瀏覽器。

## 授權

MIT © 2026 [nourddinak](https://github.com/nourddinak)

</div>
