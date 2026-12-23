---
name: vertical-shorts-maker
description: 影片製作技能，做橫式長片（16:9）和直式 Shorts（9:16）。從題目、分鏡腳本、事實核對、素材、旁白、合成、審片到封面與上架資料，一關一關帶使用者做完，輸出 mp4 與 srt。當使用者說「做影片」「做長片」「做教學影片」「做 Shorts」「做短影音」「做直式影片」「把長片改成 Shorts」「寫影片腳本」「合成影片」「用 Google Flow 做影片」「讓圖片動起來」「用影片技能」時使用。
---

# 影片製作技能：長片＋Shorts（v0.11.2｜2026-12-20）

AI 負責寫稿、做素材、合成、檢查；使用者在 🛑 關卡決定要不要往下做。

## 第一次使用：先檢查軟體

先執行這兩行。都成功就直接往下做，不用每次檢查：

```powershell
python -c "import PIL, edge_tts; print('ok')"
ffmpeg -version
```

有缺的，列表告訴使用者缺什麼、做什麼用，**同意後幫他裝**。清單和指令看 [AGENT_SETUP.md](https://github.com/AImaster888/vertical-shorts-maker/blob/main/AGENT_SETUP.md)。

## 先確認三件事（使用者已經講過的不要再問）

1. 做哪一種：長片、Shorts，或兩種都要。
2. 給誰看，看完要記得什麼。
3. 手上有什麼素材：照片、截圖、影片、錄音、文件。

| | 長片 | Shorts |
|---|---|---|
| 畫面 | 16:9，1920×1080 | 9:16，1080×1920 |
| 用途 | 把一件事從頭教會 | 只講一個重點 |
| 長度 | 照內容需要，不硬壓縮 | 先以 60 秒內為目標，最長 3 分鐘 |
| 字幕 | 底部深藍字幕條 | 疊在畫面上，避開手機按鈕 |
| 細節 | 讀 `references/long.md` | 讀 `references/shorts.md` |

**做 Shorts 一定先提醒使用者：上下左右要留白，不然字和臉會被手機切掉或蓋住。** 數字和提醒用語在 `references/shorts.md`。

兩種都要時，**先完成長片，再另外寫 Shorts 的稿**。不要把長片剪一段就當 Shorts。

## 流程與關卡

| 步驟 | 做什麼 | 交給使用者 |
|---|---|---|
| 1 腳本 | 照 `references/script.md` 寫「畫面｜旁白」表和事實核對表 | |
| 1b 交叉審稿（選用） | 照 `references/crosscheck.md` 請另一家 AI 挑錯，先確認命令列打通 | 🛑 關卡 1：腳本和審稿意見一起確認 |
| 2 素材 | 先講留白，再照 `references/assets.md` 準備。有人物的片子照順序：**角色圖 → 平面圖 → 每鏡第一張圖** | 🛑 關卡 2：圖片逐張看過 |
| 2b 動態影片（選用） | 照 `references/flow.md` 用 Google Flow 把圖片變成影片 | 🛑 先報點數，同意才生成；先試 1 鏡 |
| 3 旁白 | 照 `references/voice.md` 選聲音：使用者錄音，或先用練習語音試聽；正式版用 `scripts/make_voice.py`（Gemini TTS 或 BreezyVoice） | 確認讀音和聲音 |
| 4 合成 | 寫 `project.json`，執行 `scripts/make_video.py` | 先交第一版 |
| 5 審片 | 照 `references/review.md` 自己先檢查、修好；配音可用 `scripts/check_voice.py` 比對腳本 | 🛑 關卡 3：使用者從頭看到尾 |
| 6 上架資料 | 照 `references/upload.md` 寫標題、說明、封面 | 使用者自己上傳 |

沒過關卡就不往下做。使用者說「直接做到好」才可以跳過關卡，但自我檢查照做。

## 合成

1. 在使用者的工作資料夾建立影片資料夾，從 `examples/long/` 或 `examples/short/` 複製 `project.json` 來改。不要直接改技能裡的範例。
2. 欄位照 `references/project-json.md` 填。
3. 執行：

```powershell
python -X utf8 "<技能資料夾>/scripts/make_video.py" --config "<影片資料夾>/project.json" --stills
```

4. 打開 `成品/*_抽格檢查.jpg` 看每個鏡頭，再進審片。

人物要開口講話時，**先定聲音再做動態影片**，見 `references/flow.md`。

只想先看版面、還不要聲音，加 `--silent`。改一句旁白只會重新產生那一句。

缺 Python、FFmpeg 或套件時，請使用者執行 repo 的 `install.cmd`，或照 `AGENT_SETUP.md` 處理。

## 一定要遵守

- 旁白裡的數字、日期、人名、法規都要有出處。查不到就標「待確認」，不要自己補。
- 生圖和封面用 ChatGPT Images 2.6（Codex 內建生圖）或 Nano Banana 3。封面和短標題的字可以一起畫，但要逐字核對；字幕、表格、數字、長句由程式疊。
- 版型、人物、運鏡看內容選，不要整支套同一種。一個鏡頭只動一個方向，到位就停。
- AI 圖、AI 影片要標「AI 生成示意」，不能當成真實成果或現場照片。
- 機密、採購應保密事項、個人資料，不放進腳本、圖片和提示詞。截圖先遮住帳號、姓名、電話。
- 金鑰、密碼不寫進腳本、`project.json` 或任何專案檔，不顯示在回覆裡。使用者貼進對話時，提醒他作廢重建。
- 沒有本人同意，不用真人的臉或聲音做 AI 生成。
- 內建語音 edge-tts 授權不明，**只供練習**。對外發布前照 `references/voice.md` 換成錄音或可商用的語音。
- 要付費的工具先講費用，使用者同意才用。
- 不替使用者上傳或公開影片。
- 改版另存新版號（v0.1、v0.2），舊版留著。
