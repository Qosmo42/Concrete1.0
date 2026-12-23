# 用 Google Flow 把圖片變成會動的影片

[Google Flow](https://flow.google.com/) 可以生圖，也能把圖片變成幾秒的動態影片。需要 Google 帳號，**生影片會扣點數**。

Flow **沒有官方的指令工具（CLI）**，要在網頁上操作。Claude Code、Codex、Antigravity 都是透過 Chrome 幫使用者操作網頁。
網路上有第三方做的 Flow CLI，不是 Google 出的，會用到使用者的登入資料，不要自行安裝。

## 🛑 開始前一定要先講

1. 先算點數給使用者看，**同意才生成**。
2. 先做 **1 鏡試片**，使用者看過再做其他的。
3. 只按單次「核准」，不按「一律核准」。
4. 跳出驗證或 `unusual activity` 就停手，請使用者自己處理，不要繞過。

**點數怎麼算**（`Omni 1.2 Flash`、720p，2026-12-20 實測，以 Flow 畫面為準）：

| 項目 | 數字 |
|---|---|
| 每秒 | 3 點，5 秒一鏡是 15 點 |
| 升到 1080p 下載 | 不另外扣點 |
| 一鏡等待時間 | 約 2 到 3 分鐘，含下載 |
| 實例 | 24 鏡、共 131 秒：393 點，從準備到成片約 1 小時 32 分 |

## 連上 Chrome（只設定一次）

| AI 工具 | 做法 |
|---|---|
| Antigravity | 在 MCP 設定加入下方的 `chrome-devtools` |
| Claude Code | 用 Claude in Chrome；或一樣加入 `chrome-devtools` |
| Codex | 一樣加入 `chrome-devtools` |

```json
{
  "mcpServers": {
    "chrome-devtools": {
      "command": "npx.cmd",
      "args": ["-y", "chrome-devtools-mcp@latest", "--autoConnect"]
    }
  }
}
```

1. 需要 Node.js。`npx.cmd` 是 Windows 的寫法，其他系統改成 `npx`。
2. 使用者在 Chrome 打開 `chrome://inspect/#remote-debugging`，勾選允許遠端偵錯。這會讓 AI 能操作這個 Chrome，**建議另開一個 Chrome 使用者設定檔**，只登入 Flow 要用的帳號，用完就取消勾選。
3. 使用者自己登入 Flow。AI 不輸入帳號密碼。

連不上也沒關係：AI 把每一鏡的提示詞和秒數列好，使用者自己在 Flow 貼上、生成、下載，後面照樣合成。

## 步驟

### 1. 先把圖準備好

- 圖片照 `references/assets.md` 生好、逐張看過。Flow 也能用 Nano Banana 生圖。
- 長片用 16:9，Shorts 用 9:16，Shorts 記得上下左右留白。
- **地圖、圖表、有字的畫面不要拿去生影片**，字和路線會變形，用圖解或靜態圖就好。

### 2. 列出鏡頭表

每鏡寫：編號、圖檔、秒數、提示詞、點數。秒數比旁白長一點，最短 4 秒。加總點數後給使用者確認。

提示詞用英文，只寫一種鏡頭運動，加一兩個小動作：

```text
Slow cinematic push-in over the harbor in golden morning light. Gentle ripples move across the water, tiny cars drive along the road. The ship stays moored. Soft harbor wind, nobody speaks, no spoken dialogue, no extra text, no new people appear, no cuts.
```

### 3. 上傳圖片

AI 工具可能讀不到專案資料夾以外的圖。這時打開檔案總管，**請使用者一次把圖全部拖進 Flow**，最快。

### 4. 一鏡一鏡生成

| 設定 | 選什麼 |
|---|---|
| 模式 | 影片 → **影格**，把圖放進「開始」 |
| 模型 | `Omni 1.2 Flash` |
| 比例 | 16:9 或 9:16 |
| 數量 | **x 1**。預設可能是 x 2，會多扣點 |
| 秒數 | **每一鏡都重設**。Flow 會記住上一鏡的秒數 |

送出前再看一次：圖對不對、秒數、x 1、點數。一次只做一鏡，完成再做下一鏡。

### 5. 下載

選「1080p 已提升畫質」。沒有這個選項就下載 720p。存成 `素材/影片/<鏡頭 id>.mp4`，不要留在下載資料夾。

### 6. 檢查後合成

看有沒有變形、多出人物、亂碼字、動作怪。不行就改提示詞重做那一鏡，重做也要扣點，先問。

填進 `project.json`：

```json
{"id": "02_港口", "video": "素材/影片/02_港口.mp4", "narration": "這一鏡的旁白。", "audio": "語音/02_港口.wav"}
```

`image_note` 記得寫「AI 生成示意」。片段比旁白短，會停在最後一格。

## 聲音：兩種做法

**先把腳本念出來、聽過、定案，再做影片。** 先有聲音，才知道每一鏡要幾秒，也不會影片做好了才發現台詞太長。

| 做法 | 適合 | 怎麼填 |
|---|---|---|
| **自己配旁白**（建議） | 旁白、教學、介紹 | 照 `references/voice.md` 產生音檔。程式只用片段的畫面 |
| **用 Flow 生的聲音** | 人物開口講話 | 加 `"video_sound": true`，程式用片段原本的聲音，嘴型才對得上 |

用 Flow 生人物講話：

- 模式改選 影片 → **素材**，加入角色和固定的語音。「影格」模式不能固定語音。
- 4 秒一鏡，台詞 12 個字以內。寫明 `Taiwanese Mandarin` 和台詞，說完停住。
- `narration` 填實際講的話，字幕才會一致。
- 一鏡只讓一個人講話，臉朝鏡頭、不要被擋住，嘴型比較準。
- **不要把自己配的旁白硬疊在開口講話的臉上**，嘴型會對不上。想用自己的聲音，就改成旁白，畫面不拍講話的嘴。
- 每一鏡都要有人聽過，確認沒有唸錯或被切斷。
