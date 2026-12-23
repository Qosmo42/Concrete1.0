# 請另一家 AI 審腳本

自己寫的稿，自己常看不出問題。腳本寫完、交給使用者之前，請**另一家** AI 挑錯：

| 用哪個寫 | 請誰審 |
|---|---|
| Claude Code | Codex 或 Antigravity |
| Codex | Claude Code 或 Antigravity |
| Antigravity | Claude Code 或 Codex |

這一步是選用。只裝一家 AI 也能做影片，跳過時要告訴使用者「沒有交叉審稿」。

## 1. 先打通命令列（只做一次）

**有視窗版，不代表命令列能用，登入也是分開的。** 先檢查：

```powershell
python -X utf8 "<技能資料夾>/scripts/ask_other_ai.py" --check
```

缺的先問使用者要不要裝，**登入由使用者自己做**：

| 工具 | 安裝 | 登入 |
|---|---|---|
| Codex | `npm install -g @openai/codex`（要 Node.js） | 執行 `codex login` |
| Claude Code | 照[官方說明](https://code.claude.com/docs) | 執行 `claude auth login` |
| Antigravity | 照[官方說明](https://antigravity.google/docs/cli/install)，指令叫 `agy` | 執行一次 `agy`，照畫面登入 |

- 裝好後，關掉 AI 工具再打開，才抓得到新指令。
- Antigravity 的命令列在 Windows 有人回報：[被別的程式呼叫時沒有回覆](https://github.com/google-antigravity/antigravity-cli/issues/76)。作者還沒測過這一家，先用一份短稿試；不通就把腳本貼到 Antigravity 視窗。
- Gemini CLI 從 2026-06-18 起，個人 Google 帳號不能再用，[Google 改推 Antigravity CLI](https://developers.googleblog.com/an-important-update-transitioning-gemini-cli-to-antigravity-cli/)。

## 2. 送審

🛑 先告訴使用者：**腳本會傳給那一家公司，也會用掉那一家的額度。** 確認沒有機密、採購應保密事項、個資，同意才送。要用哪個模型也先問。

```powershell
python -X utf8 "<技能資料夾>/scripts/ask_other_ai.py" --file "<影片資料夾>/腳本.md" --with codex
```

`--with` 可填 `codex`、`claude`、`agy`；指定模型加 `--model`。意見會存成 `腳本_審稿_codex.md`。

## 3. 看意見

- **對方也會看錯，不要照單全收。** 數字、日期一律回到原始資料確認。
- 列表給使用者：問題、改或不改、理由。改完照樣過關卡 1。
- 一次就夠。有大改才送第二次。
- 送不出去就照實說，不可以自己假裝成另一家審過。
