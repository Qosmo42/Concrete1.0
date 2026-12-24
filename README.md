# PyJudge — TQC+ Python 3 程式自動比對器

PyJudge 是 `compare.bat` 的網頁應用版，用 Flask 製作。
它會用**同一份輸入**分別執行「標準答案」與「受測程式」，逐行比對兩者的螢幕輸出；
如果題目需要寫入檔案，也會一併比對**寫出來的檔案內容**，並顯示「正確」或「錯誤」。

## 功能

- **題庫 90 題**：內建 TQC+ Python 3 第 1～9 類全部 90 題，每題 3～9 組測資（題目範例 + 補充的邊界測資），和標準答案比對。
  - 「輸入與輸出交雜」的題目（如 409、609、705），會自動從範例中分離出輸入資料。
  - 第 9 類的資料檔（`read.txt`、`data.txt`、`read.dat`）會自動放進執行資料夾。
  - 程式**寫入或修改的檔案**（如 901 的 `write.txt`、903 的 `data.txt`）會自動偵測並比對檔案內容。
- **左側題目清單**：依 9 大類展開／收合，標示 I/O、讀檔、寫檔，目前題目自動標亮。
- **題目說明直接顯示**：設計說明、輸入說明、輸出說明、範例輸入/輸出分區排好，放在程式框左邊。
- **單題評分**：貼上程式碼或上傳 `PYA101.py`，可再加入自訂測資（多組用一行 `=====` 隔開）。
- **批次評分**：一次選取多個 `PYAxxx.py`，依檔名中的題號自動對應題目，產生總表與每題的比對細節。
- 左右對照的逐行差異表，不同的行會標紅；顯示 stderr 錯誤訊息，並偵測執行錯誤與執行逾時（超過 5 秒）。
- 評分結果會隨機顯示加油打氣的話（全對、差一點、還要加油各有不同訊息），首頁也有每日打氣。
- 一般模式忽略行尾空白與結尾空行；勾選「嚴格模式」則必須完全相同。
- 每次執行都在獨立的暫存資料夾中進行，互不干擾。


## 套件列表

| 套件 | 版本 |
|---|---|
| Python | 3.13 |
| Flask | 3.1.3 |
| Werkzeug | 3.1.9 |
| Jinja2 | 3.1.6 |

（其餘皆為 Python 標準函式庫：`subprocess`、`difflib`、`tempfile`）

## 安裝與執行

```bash
pip install -r requirements.txt
python app.py
```

接著用瀏覽器開啟 <http://127.0.0.1:5000>。

## 使用方法

1. 首頁列出 90 題，點題號進入該題。
2. 貼上程式碼或上傳 `.py`（也可以按「標準答案」載入後自行修改來測試）。
3. 按「開始評分」查看每組測資的比對結果。
4. 想一次檢查很多題：在首頁選取多個 `PYAxxx.py` 後按「批次評分」。

## 專案結構

```
app.py                 Flask 網頁路由
judge.py               執行程式、比對螢幕輸出與檔案的核心
tools/build_bank.py    把老師的 TQC_python 題庫轉成 problems/ 的工具
tools/extra_tests.py   補充測資（只需寫輸入，正確輸出由標準答案產生）
problems/<題號>/
    problem.json       題目說明與測資
    answer.py          標準答案
    template.py        題目檔 PYDxxx.py
    data/              執行時提供的資料檔
templates/  static/    網頁樣板與樣式
screenshots/           執行畫面截圖
```

## 成果

### 首頁（90 題）
![首頁](screenshots/home.png)

### 第 1 類 101 整數格式化輸出
| 正確 | 錯誤（向左靠齊寫成向右靠齊） |
|---|---|
| ![](screenshots/101_correct.png) | ![](screenshots/101_wrong.png) |

### 第 3 類 304 迴圈倍數總和
| 正確 | 錯誤（`range` 少了 +1，輸入 25、100、5 時漏加） |
|---|---|
| ![](screenshots/304_correct.png) | ![](screenshots/304_wrong.png) |

### 第 9 類 901 成績資料（寫入檔案）
螢幕上兩者都沒有輸出，只有比對 `write.txt` 的內容才抓得到錯誤（忘了換行）。

| 正確 | 錯誤 |
|---|---|
| ![](screenshots/901_correct.png) | ![](screenshots/901_wrong.png) |

### 第 9 類 904 資料計算（讀取檔案）
| 正確 | 錯誤（最重者誤用身高欄位） |
|---|---|
| ![](screenshots/904_correct.png) | ![](screenshots/904_wrong.png) |

### 批次評分
![批次評分](screenshots/batch.png)

### 示範影片
[PyJudge 操作示範](https://youtu.be/yups9Gg1hW4)

## 補充說明

- 題庫的題目、標準答案與資料檔來自課程提供的 TQC_python 教材。
- 題目範例大多只有 1 組，因此每題另外補了 2～6 組測資（見 `tools/extra_tests.py`），涵蓋 0、負數、剛好整除、單筆資料等邊界情況。
- 判斷方式與 `compare.bat` 相同：`python 標準答案.py < 輸入 > 答案輸出`、`python 受測程式.py < 輸入 > 受測輸出`，再比對兩份結果。