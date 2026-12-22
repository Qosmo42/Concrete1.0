# SFX Path Check

A read-only, dependency-free CLI for spotting filename problems before moving a
game-audio library between macOS and Windows.

把遊戲音效庫搬到另一台電腦前，先找可能撞名或在 Windows 上不能使用的路徑。
工具只讀取資料夾和檔名，不打開音檔、不改名、不移動、不上傳。可離線使用。

## 快速開始

需要 Python 3.9 或更新版本，不用安裝套件。解壓後，在終端機切換到本資料夾，掃描要檢查的音效資料夾：

```bash
# macOS：換成自己的音效庫路徑
python3 sfx_check.py "/Volumes/Audio/SFX"
```

```powershell
# Windows：換成自己的磁碟機與資料夾
py -3 sfx_check.py "E:\\SFX"
```

若還沒準備好音效資料夾，要先確認能執行，可改掃描目前資料夾：
`python3 sfx_check.py .`，Windows 則用 `py -3 sfx_check.py .`。
它應顯示找不到音效檔，不會建立任何檔案。

預設在畫面顯示結果。加 `--json` 可輸出結構化報告；
非 ASCII 字元會用可還原的 Unicode 跳脫表示。報告只含相對路徑，但仍可能包含私人
專案名稱，分享前請先檢查。
如果指定的根資料夾不存在或無法掃描，`--json` 仍會輸出報告，
在 `scan_errors` 列出原因並回傳結束碼 `2`。命令列參數本身不合法時，
仍會顯示一般的參數錯誤。

### 選用：相對路徑長度提醒

例如你希望音效相對路徑不要超過自己設定的 120 個 UTF-16 單位：

```bash
python3 sfx_check.py "/Volumes/Audio/SFX" --relative-budget 120
```

只計算所選根資料夾以下的路徑（含分隔符），超過才提醒，等於上限不報警。
一般英文字母占一個單位，不少 emoji 占兩個。這是自訂門檻，不是 Windows 的
MAX_PATH 判定，也不含目的資料夾的長度。不加此參數就不執行長度檢查。

### 報告怎麼看

| 項目 | 例子 |
| --- | --- |
| `portable-name-collision` | `Door.wav` 和 `door.WAV`，或同樣顯示為「Café」但 Unicode 不同的兩個名稱 |
| `windows-character` | `Ambience:Night/room.wav` 的資料夾名稱含冒號 |
| `windows-trailing` | `Footsteps./stone.wav` 的資料夾名稱以句點結尾 |
| `windows-device` | `NUL.wav`、`COM1.wav` 等保留名稱 |
| `relative-path-budget` | 長度超過自行設定的相對路徑門檻 |
| `scan-error` | 某個資料夾或項目無法讀取，結果不完整 |

也會找出拼法相撞的上層資料夾，即使裡面的音檔名稱完全不同。
掃描以常見音訊副檔名辨識，不驗證檔案格式，不跟隨符號連結或 Windows junctions。
辨識副檔名時會忽略檔名尾端的空格與句點，但報告會保留原始檔名。
只看此次掃描涵蓋的音效路徑，不解析 Unreal、Logic 或 Soundly 的檔案參照，
不檢查目的磁碟的絕對路徑長度，也不保證所有檔案系統行為一致。

結束碼：`0` 掃描完成且未發現上述問題；`1` 找到問題；`2` 掃描不完整或執行錯誤。
沒有找到音效時會明確顯示數量是 0。

## 測試

```bash
python3 -m unittest -v
```

測試只建立臨時資料夾與合成檔名，不含任何音效或遊戲素材。
本版在 Linux 實際執行測試；macOS、Windows 尚待實機驗證。


## 維護與授權

維護者：[PecorinneMirai](https://github.com/PecorinneMirai)。
本專案採 [MIT 授權](LICENSE)。功能變更見 [CHANGELOG](CHANGELOG.md)，
回報問題及測試方式見 [CONTRIBUTING](CONTRIBUTING.md)。


## 實測紀錄

在 macOS 上用預設設定掃描一個含 36 個音訊檔的本機資料夾，沒有發現命名問題、掃描錯誤或跳過的連結。這次只做唯讀掃描，未在 Windows 上驗證實際搬移。
