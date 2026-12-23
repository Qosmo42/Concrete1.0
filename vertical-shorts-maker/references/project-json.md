# project.json 欄位

路徑都相對於 `project.json`。

## 整支影片

| 欄位 | 用途 |
|---|---|
| `format` | `long` 長片 16:9；`short` Shorts 9:16（沒填就是 `short`） |
| `output_name` | 輸出檔名，建議含版號，例如 `收音教學_v0.1` |
| `caption` | `bar` 底部字幕條（長片預設）；`burn` 疊在畫面上（Shorts 預設）；`srt` 畫面不放字，只輸出字幕檔 |
| `say_map` | 只改讀音、不改字幕，例如 `{"10 GB": "十 G B"}` |
| `host` | 角落主持人，去背 PNG：`{"image": "主持人.png", "side": "right"}`。長片的字卡不會套用，避免擋住內容 |
| `image_note` | 圖片與影片鏡頭左上角的標示，例如「AI 生成示意」 |
| `footer` | 字卡左下角的小字 |
| `voice`、`rate` | 練習語音的聲音與語速 |
| `max_seconds` | 超過會提醒，不會自動剪 |
| `align` | 填 `true` 會用語音辨識對準字卡出現的時間，比較慢，要另外安裝 `faster-whisper` |

## 每個鏡頭（`scenes`）

| 欄位 | 用途 |
|---|---|
| `id` | 鏡頭名稱，不能重複 |
| `narration` | 旁白，也是字幕 |
| `audio` | 這個鏡頭的錄音檔。沒填就用練習語音 |
| `image`／`video`／`card` | 三選一：圖片、影片片段、字卡 |
| `video_sound` | 填 `true` 就用影片片段原本的聲音，人物開口講話時用。不能和 `audio` 一起填 |
| `fit` | 圖片用。`cover` 裁切填滿（預設）；`contain` 不裁切，截圖用；`safe` 縮到 78%、四周模糊補滿，字或人太靠邊時用 |
| `title` | 圖片、影片鏡頭上方的大標，`\n` 換行，最多兩行 |
| `camera` | 圖片運鏡：`push_in` 慢慢推近（預設）、`pull_out` 拉遠、`pan_left`／`pan_right`／`pan_up`／`pan_down` 平移、`still` 不動。`contain`、`safe` 固定不動 |
| `host` | 這一鏡改用別的主持人，填 `null` 就不放 |
| `focus` | 裁切時保留的位置，`[0,0.5]` 靠左、`[1,0.5]` 靠右 |
| `box` | 橘框 `[x, y, 寬, 高]`，用 0～1 的比例，要搭配 `contain` |
| `note` | 只改這一鏡的左上角標示，填 `""` 就不顯示 |
| `transition` | 換畫面的方式：`fade` 淡入（長片預設）、`slide_left`（Shorts 預設）、`slide_right`、`slide_up`、`slide_down`、`zoom` 往前穿過、`cut` 直接切 |

## 字卡（`card`）

| 欄位 | 用途 |
|---|---|
| `tag`、`title`、`subtitle` | 小標籤、標題（`\n` 換行，最多兩行）、副標 |
| `accent` | `blue`、`orange`、`green`、`red`、`cyan`、`gold`、`purple` |
| `items` | 條列：`emoji`、`label`、`text`、`color`、`cue` |
| `stats` | 數字，長片用：`num`、`label`、`color`、`cue` |
| `person` | Shorts 用，圖解上方的火柴人：`{"pose": "ask", "say": "一句話"}`，`pose` 可填 `ask`、`point`、`happy` |
| `top_image` | Shorts 用，圖解上方放人物場景圖，人臉位置用 `focus` 調 |
| `highlight` | 重點句：`text`、`color`、`solid` |

`cue` 填旁白裡的詞，大約念到那個詞時出現（依字數估算）。對不準時把 `align` 設成 `true`。
