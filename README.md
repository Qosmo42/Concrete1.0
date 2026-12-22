# 留白 AI 智慧行程助理

人工智慧倫理（SM105）　第十一組

週六上午有家教，下午想上插畫課，還排得下 90 分鐘的期末複習嗎？「留白」用本機 AI 整理活動公告，讓學生先核對、再排程。時間不夠時，畫面會列出哪些任務被擠掉，讓使用者決定要改哪一項。

**[閱讀期末專案規劃書](PROJECT.md)　 [下載 Word 版](https://github.com/b0909228402-coder/liubai-ai-scheduler/raw/refs/heads/main/Project-Plan.docx)　 [直接下載有聲 Demo（MP4，1 分 45 秒）](https://github.com/b0909228402-coder/liubai-ai-scheduler/raw/refs/heads/main/media/liubai-demo.mp4)　 [查看測試結果](results.json)**

[![操作影片預覽。點圖開啟 MP4 檔案頁](media/demo-preview.jpg)](media/liubai-demo.mp4)

觀看影片免安裝、免登入。若影片頁未顯示播放器，請按 **Download raw file**。實機錄影使用模擬行程，配有滑鼠操作提示、台灣華語合成旁白及繁體中文字幕。GitHub 提供檔案瀏覽，互動網頁在個人電腦執行。

## 建議從這三個畫面開始

| 影片位置 | 操作與檢查 | 對應程式 |
|---|---|---|
| 00:17 | 會議與家教重疊 30 分鐘，在儲存前就能看到提示。 | [時段檢查](static/constraints.js) |
| 00:47 | 插畫課報名費從 250 元改成 480 元，檢查 AI 讀取的結果及遮罩後原文。 | [公告分析](live_ai.py) |
| 01:23 | 交通改成 60 分鐘，複習排不進去。移除插畫課，複習重新排入。 | [排程求解](planner.py) |

## 如何查證實驗

- **資訊抽取**　對照 [80 篇合成測試文](events_test.csv)、[暫定標註](labels_test.csv)、[Qwen 原始預測](qwen.jsonl) 與 [錯誤清單](errors.json)。例如 TEST001 將低消誤判為 0 元。[事後回測](review_results.json) 使用同一批文本，沒有獨立驗證。
- **活動推薦**　[開發集](events_dev.csv) 包含 5 篇官方事實摘要及 15 篇模擬文。[推薦程式](recommend.py) 只搜尋這 20 篇。[另 3 筆官方場次](listings.py) 只供瀏覽。6 組查詢共 18 席，保留名額後，小型主辦從 10 席增至 11 席，主題相關席次從 10 席減至 9 席。
- **排程與隱私**　[評測程式](evaluate.py) 檢查期限、休息、交通與個資遮罩。6 組情境均無重疊，急件如期排入 5／7 件。10 個敏感片段仍漏掉 1 個。請只輸入虛構資料。

## 在 Windows 實際操作

安裝 Python 3.13（64 位元）和 Git。在專用的空資料夾中開啟 PowerShell，依序執行下列指令。也可從 **Code → Download ZIP** 下載並解壓縮，進入含有 setup.ps1 的資料夾後從第三行開始。

```powershell
git clone https://github.com/b0909228402-coder/liubai-ai-scheduler.git
Set-Location liubai-ai-scheduler
.\setup.ps1
.\demo.cmd
```

首次設定會在專案上一層建立 .venv 與 models，需連網安裝套件並下載約 627 MB 模型。[安裝程式](setup.ps1) 會核對模型雜湊。使用 [Qwen2.5-0.5B-Instruct](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF) 和 [多語 MiniLM](https://huggingface.co/Xenova/paraphrase-multilingual-MiniLM-L12-v2)，本機推論免 API 金鑰。

啟動後瀏覽器會開啟 http://127.0.0.1:8765 。請保留預設示範週，輸入「週六上午十一點社團會議一小時」試試撞期提醒。重新整理會重置行程，關閉命令視窗可停止服務。下載的 .ics 檔案需自行保管。

首頁沿用本機範例。只有主動按下「更新演唱會」才會讀取[文化部演唱會資料](https://data.gov.tw/dataset/6013)，依[政府資料開放授權條款第 1 版](https://data.gov.tw/license)使用。活動資訊可能過期，請回原公告查證。

## 重現測試

完成安裝後，在專案目錄執行下列指令。

```powershell
$py = "../.venv/Scripts/python.exe"
& $py -X utf8 -m unittest -v
& $py -X utf8 evaluate.py
& $py -X utf8 compare_review.py
```

evaluate.py 會用已保存的預測重新評分，並重新執行推薦、遮罩與排程測試。results.json 中的抽取數列依序為正確數、誤填數、漏填數、精確率及召回率。compare_review.py 會更新 review_results.json。若想重新推論，請在另一份專案副本中將 qwen.jsonl 改名備份，先執行 infer.py，再重跑評分。要測試瀏覽器操作，可在同一虛擬環境安裝 playwright，搭配 Microsoft Edge 執行 browser_test.py。

實驗資料尚待組員獨立複核。程式、合成案例與文件使用 Codex 協助製作。
