# 影片製作技能：長片＋Shorts

**v0.11.2｜2026-12-20**

教 AI 照一套固定流程做影片：寫腳本、查事實、準備素材、配旁白、上字幕、審片、寫上架資料。
橫式長片（16:9）和直式 Shorts（9:16）都能做。可用於 Claude Code、Codex、Antigravity。

流程整理自 YouTube 頻道「[Joe講給你聽](https://www.youtube.com/channel/UCo5GPtu_AVxksAlStMXRnag)」的實際製作經驗。

## 第一步：把這段貼給 AI，讓它幫你裝

打開 Claude Code、Codex 或 Antigravity，貼上：

```text
請幫我安裝這個影片技能：https://github.com/AImaster888/vertical-shorts-maker
先讀裡面的 AGENT_SETUP.md，檢查我的電腦，列表告訴我哪些軟體已經有、哪些還沒裝。
我同意後，你再幫我裝。裝好後做兩支測試影片給我看。
```

AI 會照順序做：

```text
檢查電腦 → 列出缺什麼 → 🛑 你同意 → 幫你安裝 → 試做兩支影片 → 開始用
```

### 要裝哪些軟體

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

### 不想用 AI 裝

1. [下載 ZIP](https://github.com/AImaster888/vertical-shorts-maker/archive/refs/heads/main.zip)，**整個解壓縮**。
2. 雙擊 `install.cmd`。缺 Python 或 FFmpeg 時會先問你，輸入 `Y` 才會安裝。

看到「全部完成」就是裝好了。Windows 若跳出安全提醒，確認檔案是從這個網址下載的，再決定要不要執行。

## 開始用

**建議模型：Claude Code 選 Opus 5.5、思考程度「中」。** 作者實際使用，這樣就很好用；Sonnet 5.5 開到「高」，效果仍不理想。ChatGPT Astra 6.3 效果也好，但很貴。這是個人經驗，其他模型沒有逐一比較。

重開 AI 工具，說：

> 用影片技能，幫我做一支 Shorts，題目是【　】，給【誰】看。

> 用影片技能，幫我做一支長片，把【　】從頭教會。

> 用影片技能，從這支長片的腳本，另外寫一支 Shorts。

## 流程

```text
題目 → 腳本＋事實核對 → 另一家 AI 審稿（選用） → 🛑 你確認 → 素材 → 🛑 你確認 → 旁白 → 合成 → AI 先審片 → 🛑 你確認 → 上架資料
```

| | 長片 | Shorts |
|---|---|---|
| 畫面 | 1920×1080 | 1080×1920 |
| 用途 | 把一件事從頭教會 | 只講一個重點 |
| 字幕 | 底部字幕條 | 疊在畫面上，避開手機按鈕 |
| 範例 | [examples/long](vertical-shorts-maker/examples/long/project.json) | [examples/short](vertical-shorts-maker/examples/short/project.json) |

每個鏡頭可以放照片、截圖、影片片段或圖解，也能加主持人；照片會慢慢運鏡。旁白可以用自己的錄音。

**做 Shorts 記得上下左右留白**：上 200、下 440、左右各 120（畫面 1080×1920）。字和人臉超出去，會被手機切掉或蓋住。

## 裡面有什麼

| 位置 | 內容 |
|---|---|
| [SKILL.md](vertical-shorts-maker/SKILL.md) | 流程、關卡、一定要遵守的事 |
| `references/` | 長片、Shorts、腳本、素材、聲音、欄位、審片、上架、交叉審稿，各一份 |
| `scripts/make_video.py` | 合成程式，輸出 mp4 和 srt |
| `scripts/ask_other_ai.py` | 把腳本送給另一家 AI 審，也能檢查命令列有沒有打通 |
| `scripts/check_voice.py` | 把配音轉成文字，跟腳本比對 |
| `scripts/make_voice.py` | 配音程式，用 Gemini TTS 或 BreezyVoice 產生旁白 |
| `install.cmd`、`install.ps1` | 安裝程式 |
| [AGENT_SETUP.md](AGENT_SETUP.md) | 給 AI 看的安裝手冊 |

## 使用前請注意

- 內建旁白（edge-tts）授權不明，**只供練習**。對外發布請用自己的錄音，或看 [聲音工具與授權](vertical-shorts-maker/references/voice.md) 選可商用的。
- 機密、採購應保密事項、個人資料，不要放進腳本或圖片。
- **金鑰和密碼不要貼進 AI 對話，也不要放進影片資料夾。** 這個專案裡沒有任何人的金鑰，要用就用你自己的。
- AI 生成的畫面要標示，不要當成真實成果。
- 生圖和封面要用你自己的 ChatGPT Images 2.6（Codex）或 Nano Banana 3，技能只提供提示詞和做法。
- 讓圖片動起來用 Google Flow，會扣你帳號的點數，AI 會先報點數、你同意才做。看 [做法與實測點數](vertical-shorts-maker/references/flow.md)。
- 請另一家 AI 審稿時，腳本會傳給那一家公司，AI 會先問你。
- 不會替你上傳影片。
- 只在 Windows 11 測試過。

## 版本歷程

| 版本 | 日期 | 內容 |
|---|---|---|
| v0.11.2 | 2026-12-20 | 移除課程用的郵輪腳本，這裡只留技能和安裝程式 |
| v0.11.1 | 2026-12-20 | 郵輪腳本只留文字，移除圖片與範例設定檔 |
| v0.11 | 2026-12-20 | 新增：請另一家 AI 審腳本、配音驗證、AI 用程式畫插圖；有人物的片子補上「角色 → 平面圖 → 首幀 → 聲音 → 動起來」的順序；郵輪腳本加圖卡版範例 |
| v0.10 | 2026-12-20 | 把「先檢查電腦、再安裝」放到第一步，列出必裝與選用軟體；檢查結果會列出還缺什麼；加強避免金鑰外流的設定 |
| v0.9 | 2026-12-20 | 新增 Google Flow 動態影片做法，可保留片段原本的聲音；新增配音程式 `make_voice.py`，可用 Gemini TTS 或 BreezyVoice 照腳本產生旁白；補上金鑰申請、安裝、參考音步驟 |
| v0.8.2 | 2026-12-20 | 新增建議模型 |
| v0.8.1 | 2026-12-20 | 聲音工具精簡為三個：edge-tts（練習）、BreezyVoice、Gemini TTS |
| v0.8 | 2026-12-20 | Shorts 上下左右留白提醒，檢查圖會標出被切掉的區域；新增人物場景大標、角落主持人、火柴人、上圖下圖解；圖片運鏡與更多換畫面方式；生圖與封面用 ChatGPT Images 2.6 或 Nano Banana 3；新增聲音工具與商用授權說明 |
| v0.7 | 2026-12-20 | 改成完整的影片製作流程，支援長片與 Shorts；新增截圖橘框、影片片段、自己的錄音、橫式字卡；新增安裝程式與 AI 安裝手冊；郵輪腳本移到 `course-scripts/` |
| v0.6 | 2026-12-20 | 首次公開版。圖片鏡頭直接燒上字幕；可標示「AI 生成示意」 |
| v0.5 | 2026-11-29 | 白底圖解卡、語音對時動畫（未公開） |
