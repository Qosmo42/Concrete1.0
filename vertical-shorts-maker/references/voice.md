# 聲音：用哪個工具、能不能商用

AI 旁白用這三個。**先問使用者：只是練習，還是要公開？** 使用者想自己錄音也可以，錄音沒有授權問題。

| 工具 | 什麼時候用 | 費用 | 能不能商用 |
|---|---|---|---|
| **edge-tts** | **練習優先**。技能內建，不用設定 | 免費 | 授權不明，正式發布前換掉 |
| **[BreezyVoice](https://github.com/mtkresearch/BreezyVoice)** | 正式發布，要臺灣口音 | 免費、開源 | 可以（Apache-2.0） |
| **Gemini TTS**（`gemini-3.8-flash-tts`） | 正式發布，不想裝模型 | 要 API 金鑰。每天有免費次數上限，超過要付費 | 可以 |

Gemini TTS 和 BreezyVoice 都用 `scripts/make_voice.py`。它照 `project.json` 一個鏡頭產生一個音檔，存到 `語音/`，並自動填進 `audio`。
做過的會跳過，改過旁白的才重做，使用者自己的錄音不會動到。

## Gemini TTS

### 1. 申請金鑰（使用者自己做，只做一次）

1. 用平常的瀏覽器打開 [Google AI Studio](https://aistudio.google.com/apikey)，登入 Google 帳號。
2. 按 **Create API key**，複製金鑰。**不綁付款方式，就不會產生費用。**
3. 開 PowerShell，貼上這行，把中文換成自己的金鑰：

```powershell
[Environment]::SetEnvironmentVariable('GEMINI_API_KEY','貼上你的金鑰','User')
```

**金鑰不要貼進對話，也不要寫進專案檔。** 懷疑外洩就到 AI Studio 刪掉重建。
AI 不要代替使用者操作 AI Studio，Google 會當成可疑活動擋下來。

### 2. 先試聽一鏡，同意再做全部

```powershell
python -X utf8 "<技能資料夾>/scripts/make_voice.py" --config "<影片資料夾>/project.json" --engine gemini --only "<第一鏡的 id>"
python -X utf8 "<技能資料夾>/scripts/make_voice.py" --config "<影片資料夾>/project.json" --engine gemini
```

- 換聲音加 `--voice`：`Fola`（預設）、`Leda`（女）、`Schedar`（男）。
- 換語氣加 `--style "用臺灣口音的華語，活潑一點。"`。
- 不滿意加 `--redo`，舊檔會留著。

### 3. 次數和費用

- 一個鏡頭算一次。免費層實測約**每天 10 次、每分鐘 3 次**，以 Google 當時公告為準。程式每次會等 21 秒。
- 次數用完會停下來，做好的有保留，隔天再執行會接著做。
- 免費層的文字會被拿去改進產品，**機密和個資不要放**。
- 開付費前先問使用者。

## BreezyVoice

### 1. 選一種方式

| 方式 | 適合 |
|---|---|
| [線上試用](https://huggingface.co/spaces/Splend1dchan/BreezyVoice-Playground) | 先聽聽看、只做幾句。不用安裝，但文字和聲音會上傳，不要放機密 |
| 裝在自己的電腦 | 有 NVIDIA 顯示卡，常常要用 |
| Google Colab | 電腦跑不動。有時會連不上或沒有額度，不要排在趕件當天。做法參考[山獅霸工作流](https://github.com/mathruffian-dot/shanshiba-workflow-colab) |

### 2. 裝在自己的電腦（Windows）

官方說明以 Linux 為主，Windows 有套件裝不起來，要用替代做法。**安裝步驟比較多，讓 AI 做，先取得使用者同意。**

1. 需要 Git、[uv](https://docs.astral.sh/uv/)、Python 3.10、約 10 GB 以上空間。
2. 照山獅霸工作流的 [AGENT_SETUP.md](https://github.com/mathruffian-dot/shanshiba-workflow-colab/blob/main/AGENT_SETUP.md)「2d. BreezyVoice 環境」做，只做這一段。它附了 Windows 可用的套件清單和 `winstub` 替代檔。
3. 裝好後資料夾長這樣，預設位置 `C:\AI\BreezyVoice`：

```text
BreezyVoice/
├─ code/      官方程式
├─ venv/      Python 3.10 環境
├─ winstub/   Windows 替代檔
└─ model/     模型（沒有的話，第一次執行會自動下載）
```

Linux 照[官方說明](https://github.com/mtkresearch/BreezyVoice#install)安裝，Python 環境放在同一個資料夾的 `venv/`。

### 3. 準備參考音

BreezyVoice 會模仿一段聲音，所以要先給它參考音。

- 5～10 秒、安靜、只有一個人說話，存成 wav，並寫下逐字稿。
- 只能用自己的聲音，或本人書面同意的聲音。**不要用 BreezyVoice 附的測試音檔。**
- 定了就不要換，整支影片用同一段。

### 4. 產生旁白

```powershell
python -X utf8 "<技能資料夾>/scripts/make_voice.py" --config "<影片資料夾>/project.json" --engine breezyvoice --ref "參考音.wav" --ref-text "參考音的逐字稿" --only "<第一鏡的 id>"
```

試聽沒問題，拿掉 `--only` 做全部。裝在別的位置，加 `--breezy-dir "資料夾"`。

- **數字、英文先改成國字**，寫在 `say_map`，例如 `{"10 GB": "十 G B"}`。字幕不會變。
- 唸錯的字在後面加注音，也寫在 `say_map`：`{"假日": "假[:ㄐㄧㄚ4]日"}`。
- 名字很像的 Breeze TTS 2 **不能**商用，不要裝錯。
- 速度看顯示卡。4GB 顯示卡實測很慢：2 句共 8 秒的聲音，花了約 7 分鐘（含載入模型）。句子多就用 8GB 以上的顯示卡，或改用 Colab、Gemini TTS。

## 念完要驗證

配音念完，把聲音轉回文字，跟腳本比對，抓漏字、數字唸錯、重複唸：

```powershell
python -X utf8 "<技能資料夾>/scripts/check_voice.py" --config "<影片資料夾>/project.json" --video "<影片資料夾>/成品/影片.mp4"
```

- 要先裝 `faster-whisper`（免費）：`python -m pip install faster-whisper`。第一次會下載辨識模型，之後在自己的電腦上跑，聲音不會上傳。
- 列出來的地方請人重聽。可能是真的唸錯，也可能只是聽成同音字，例如「倉庫」聽成「艙庫」。
- **沒列出來不等於沒問題**：多音字、語氣、口音抓不到，還是要有人從頭聽一遍。

## 使用前先做

- **先唸 10 秒試聽**，使用者同意聲音再做整支。
- 自己錄音：一個鏡頭一個檔，填進 `audio`。
- 人名、數字、英文先試唸。中英混在一個詞裡最容易唸錯，改成常見寫法。
- AI 偶爾會把最後一句重唸一次，長度怪怪的就重聽。
- 檔案頭尾的靜音和整支音量，合成程式會自動處理，不用先修。
- 配樂也要查授權。音量要比旁白小很多。
- 在 `上架資料.md` 記下用了哪個聲音和配樂工具，需要標示的寫進說明欄。
- 授權查證日：BreezyVoice 2026-10-31，Gemini TTS 2026-12-18。這是整理，不是法律意見，發布前再看一次官方條款。
