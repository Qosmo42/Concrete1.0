# AGENT_SETUP：給 AI 的安裝手冊

v0.11.2｜2026-12-20

> 寫給 Claude Code、Codex、Antigravity。照順序做，每一步確認成功才往下。
> 只在 Windows 11 測試過。其他系統先告訴使用者「沒有測試過」，再決定要不要繼續。

## 照這個順序做

### 1. 下載到暫存資料夾

```powershell
$d = Join-Path $env:TEMP "vertical-shorts-maker"; New-Item -ItemType Directory -Force $d | Out-Null
Invoke-WebRequest "https://github.com/AImaster888/vertical-shorts-maker/archive/refs/heads/main.zip" -OutFile "$d\main.zip" -UseBasicParsing
Expand-Archive "$d\main.zip" $d -Force
Set-Location "$d\vertical-shorts-maker-main"
```

### 2. 檢查電腦，不安裝任何東西

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1 -CheckOnly
```

### 3. 🛑 列表給使用者看，等他同意

把結果整理成這張表，**說明每個軟體做什麼用、要不要錢**，再問使用者要不要裝：

| 軟體 | 做什麼用 | 現在有沒有 | 要不要裝 |
|---|---|---|---|

同時問他要不要用選用功能：Google Flow 動態影片、Gemini TTS、BreezyVoice、請另一家 AI 審腳本、驗證配音。**不確定就先不裝**，必裝的就能做影片。

### 4. 使用者同意後安裝

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1 -Yes
```

要用 Google Flow，後面加 `-WithFlow`，會多裝 Node.js 和 Chrome，再照 `references/flow.md` 連線。

### 5. 給使用者看結果

看到「全部完成」後，再跑一次第 2 步，把「已經有」的表更新給使用者看。
告訴他兩支測試影片的位置，請他確認有畫面、有聲音。最後請他重開 AI 工具。

## 軟體清單

**必裝**（沒有就不能做影片）

| 軟體 | 做什麼用 | 費用 |
|---|---|---|
| AI 工具：Claude Code、Codex 或 Antigravity，一個就好 | 寫稿、操作、檢查 | 依各家方案 |
| Python 3.10 以上 | 執行做影片的程式 | 免費 |
| **FFmpeg** | **剪接、合成、輸出影片** | 免費 |
| Pillow（Python 套件） | 畫圖解、大標、字幕 | 免費 |
| edge-tts（Python 套件） | 練習用旁白 | 免費 |

**選用**（用到才裝）

| 想做什麼 | 要有什麼 | 費用 |
|---|---|---|
| AI 生圖、封面 | Codex（ChatGPT 帳號）或 Gemini 帳號 | 依方案額度 |
| 讓圖片動起來（Google Flow） | Google Chrome、Node.js、Google 帳號 | 扣 Flow 點數 |
| Gemini TTS 旁白 | 自己的 Gemini API 金鑰 | 每天有免費次數，超過要付費 |
| BreezyVoice 旁白 | Git、uv、NVIDIA 顯示卡（建議 8GB 以上） | 免費 |
| 請另一家 AI 審腳本 | 第二家 AI 的命令列：Codex、Claude Code 或 Antigravity，並先登入 | 用那一家的額度 |
| 驗證配音有沒有唸錯 | `faster-whisper`（Python 套件） | 免費 |

不用裝剪輯軟體，剪接由 FFmpeg 和技能裡的程式完成。

## 安裝程式不能用時，一步一步做

| 步驟 | 指令 | 怎麼確認成功 |
|---|---|---|
| 1 Python 3.10 以上 | `winget install --id Python.Python.3.12 -e` | `python --version` |
| 2 FFmpeg | `winget install --id Gyan.FFmpeg -e` | `ffmpeg -version`、`ffprobe -version` |
| 選用 Node.js | `winget install --id OpenJS.NodeJS.LTS -e` | `node --version` |
| 選用 Chrome | `winget install --id Google.Chrome -e` | 開得起來 |
| 選用 Git、uv | `winget install --id Git.Git -e`、`winget install --id astral-sh.uv -e` | `git --version`、`uv --version` |
| 3 套件 | `python -m pip install pillow edge-tts` | `python -c "import PIL, edge_tts; print('ok')"` 印出 `ok` |
| 4 放進 skills 資料夾 | 複製 `vertical-shorts-maker` 資料夾（有 `SKILL.md` 的那一層） | 見下表 |
| 5 試做 | 把 `examples` 複製到使用者的資料夾，各跑一次 `make_video.py` | 長片約 27 秒、Shorts 約 14 秒，都有聲音 |

| AI 工具 | 位置 |
|---|---|
| Claude Code | `%USERPROFILE%\.claude\skills\` |
| Codex | `%USERPROFILE%\.codex\skills\` |
| Antigravity | `%USERPROFILE%\.gemini\config\skills\` |

## 遇到問題

| 狀況 | 處理 |
|---|---|
| 裝好了卻找不到 `python` 或 `ffmpeg` | 關掉終端機和 AI 工具，重新開啟 |
| `python` 跳出 Microsoft Store | 那是捷徑，不是 Python。照步驟 1 安裝 |
| 公司電腦不能安裝軟體 | 停下來告訴使用者，請資訊單位協助，不要繞過限制 |
| 旁白產生失敗 | 檢查網路；或改用自己的錄音（`audio` 欄位），就不用連網路 |
| AI 說找不到技能 | 確認 `SKILL.md` 在 `skills\vertical-shorts-maker\` 裡，不是多包一層，然後重開 AI 工具 |

## 不要做

- 沒有使用者同意，不安裝軟體。
- 安裝技能不需要 API 金鑰或密碼。只有使用者要用 Gemini TTS 時才要金鑰，請使用者自己照 `references/voice.md` 設定，**不要請他貼進對話**。
- BreezyVoice 不是必裝。使用者要用時再照 `references/voice.md` 裝。
- 金鑰、密碼、Email、身分證字號、電話，不寫進任何專案檔，也不顯示在回覆裡。
- 已經有舊版時先備份，不要直接覆蓋。備份不要放在 `skills` 裡。
