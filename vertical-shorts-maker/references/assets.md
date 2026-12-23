# 素材與旁白

## 畫面來源

| 類型 | 什麼時候用 | 注意 |
|---|---|---|
| 照片、實拍影片 | 現場、成果、人物 | 確認拍攝與使用同意 |
| 截圖 | 操作教學 | 先遮個資，不裁切，用橘框標重點 |
| 字卡 | 數字、條列、結論 | 程式畫，字不會錯 |
| **程式畫的插圖** | 沒有照片、不想用生圖額度 | AI 寫 Python 畫，見下方 |
| AI 圖、AI 影片 | 情境示意 | 標「AI 生成示意」，不能當實績 |

先講會不會用到額度或費用。

## 程式畫的插圖

使用者只有腳本、沒有圖片時，AI 寫 Python（Pillow，必裝套件已經有）畫扁平插圖，不扣生圖點數。

1. 每鏡只畫一個重點，例如空碼頭、旅客中心、郵輪靠港。用色塊和粗線，不要追求寫實。
2. 畫成 2160×940 的 PNG。左右各留 12%，主角放中間。
3. 填進 Shorts 字卡的 `top_image`，重點文字排在圖的下面。
4. 合成後看抽格檢查圖。不像就改：「船畫大一點」「人往中間移」。

## 有人物的片子，照這個順序

**角色 → 平面圖 → 每鏡第一張圖 → 聲音 → 動起來。** 前一步沒確認，不做下一步。

1. **先創造角色。** 沒有定案的角色圖，每一鏡都會長得不一樣。做法見下方「固定角色」。
2. **再畫平面圖。** AI 不會自己知道誰在前、誰在後。由上往下看，畫一張簡單的位置圖，標出：人站哪裡、面向哪邊、門窗桌子在哪、每一鏡攝影機放哪。可以用程式畫。
3. **每鏡的第一張圖（首幀）最重要。** 影片是從這張圖長出來的，圖錯了，後面全部跟著錯。生圖時附上角色圖，並把平面圖寫成文字，例如：

```text
Foreground left: the officer, facing right. Middle: a counter. Background right: the passenger, facing left, about two metres behind the counter.
Camera in front of the counter, eye level.
```

4. 檢查首幀：臉和衣服對不對、前後左右有沒有照平面圖、人有沒有多、手和道具對不對。**有一項錯就重生這張圖，不要指望做成影片時會變好。**
5. 同一個場景換鏡頭時，攝影機留在兩個人的同一側，不然左右會突然對調。

## AI 生圖

**生圖、圖上的大字、封面，主要用這兩個。先問使用者有哪一個：**

| 工具 | 怎麼用 | 費用 |
|---|---|---|
| **ChatGPT Images 2.6** | Codex 內建生圖，直接請它畫；在 Claude Code 可用 `codex exec` 呼叫，`-i` 附參考圖。也可以用 ChatGPT 網頁 | 用 ChatGPT 方案的額度，一次畫很多張會用完 |
| **Nano Banana 3** | Gemini 網頁，或 Gemini API | 網頁用帳號額度；API 按張計費，先講費用 |

- 兩個都有：先用 Codex，可以直接存檔；額度用完再換 Nano Banana 3。
- 同一支片盡量用同一個工具。換工具時附上角色設定圖，臉才不會變。
- 兩個都沒有：用使用者的照片加圖解，不要硬生。

封面大標、畫面裡的短標題可以讓它們直接畫，字比較有設計感。**表格、數字、長句、字幕還是用程式疊**，才不會錯字。

做法：

1. 先定風格，整支片共用同一段風格描述。
2. 有固定角色時，先做一張角色設定圖，使用者同意後，每張圖都拿它當參考。
3. 長片生 16:9，Shorts 生 9:16，不要用裁切的。
4. 提示詞一定要寫留白（Shorts 必寫，見下方）。
5. 圖上要有字：逐字寫出繁體中文，並寫 `copy every character exactly, no other text`。不要字：寫 `no text, no letters, no logos, no watermark`。
6. 逐張檢查：**每個字**、手指、臉、左右方向、多出來的人、四邊有沒有留白。錯一個字就重生，或改成無字底圖再用程式疊。
7. 只改小地方時，用原圖修改並寫明「其他都不變」。

### Shorts 留白提示詞

```text
Vertical 9:16. Keep the top 10% and the bottom 23% free of text, faces and key objects; only background there.
Keep all text, faces and key objects at least 12% away from the left and right edges.
Text and face must not cover each other.
```

### 封面提示詞

```text
Vertical 9:16 cover. One large character, chest up, with a clear facial expression. High contrast, uncluttered.
Headline in Traditional Chinese, copy every character exactly, no other text: 「第一行」「第二行」
Keep the top 10% and bottom 10% free of text and props (they get cropped). Keep text at least 10% away from the left and right edges.
Text must not cover the face. No logos, no watermark.
```

### 固定角色

1. 先做一張角色設定圖：正面、側面、幾種表情和動作，🛑 使用者同意再往下。
2. 每張場景圖都附上設定圖，寫明臉、髮型、衣服不變。
3. 角落主持人要用**透明背景的 PNG**，胸口以上，填進 `host`。
4. 用自己設計的角色。不要拿真人照片去生，除非本人同意。

## AI 影片片段

用 **Google Flow** 把確認過的圖片變成會動的影片，做法、點數、檢查看 `references/flow.md`。
先確認靜態圖，再拿它去生影片。每段盡量 4 到 6 秒，太長容易變形或換場景。放進 `video` 欄位。

## 旁白

選工具、授權、複製聲音，看 `references/voice.md`。

錄音時找安靜的地方，手機離嘴約一個手掌，照 `narration` 的字念。一個鏡頭錄一個檔，填進 `audio`。字幕時間依字數分配，錄音和文字差太多就會對不上。
