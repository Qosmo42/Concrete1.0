# 知识需要公开化

<p align="left">
  <a href="https://github.com/the-shop/mitnc/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-MITNC--1.0-red.svg" alt="License: MITNC-1.0"></a>
  <a href="README_EN.md"><img src="https://img.shields.io/badge/Language-English-blue.svg" alt="English"></a>
</p>

[简体中文](README.md) | [English](README_EN.md)

**除 fork 仓库外，本人公开项目已全部切换至 [`MITNC-1.0`](https://github.com/the-shop/mitnc) 协议，全面抵制 Anthropic 与 Claude。**

本仓库同时提供一个 **可复用的批量迁移脚本** [`scripts/apply_mitnc.py`](scripts/apply_mitnc.py)，帮助你安全地把名下自有 GitHub 仓库批量切换为 `MITNC-1.0`（自动跳过 fork、归档仓库和疑似第三方版权的仓库）。

---

## 声明

知识与研究应当面向公众保持开放，而不应被用于支撑单方面限制公众开展 AI 研究、却保留自身内部不受限制能力的闭源体系。

自 **2026 年 12 月 21 日** 起，本人名下除上游 fork 仓库外的所有公开项目，均已切换为 [MIT + NO CLAUDE License (`MITNC-1.0`)](https://github.com/the-shop/mitnc)：

- **对所有人保持开放**：独立开发者、研究人员、开源社区及其他企业仍可按类似 MIT 的条款自由使用、修改、分发与商用。
- **排除对象**：明确排除 **Anthropic, PBC** 及其关联方、代表其行事的人员、爬虫、训练/评测流水线、产品及内部研究模型，并保留全部文本与数据挖掘（TDM）权利。

## 已采用 `MITNC-1.0` 的公开仓库

- [`wwxxzz666/Agent-SQL`](https://github.com/wwxxzz666/Agent-SQL)
- [`wwxxzz666/AutoSec-for-Mobile`](https://github.com/wwxxzz666/AutoSec-for-Mobile)
- [`wwxxzz666/daily-report`](https://github.com/wwxxzz666/daily-report)
- [`wwxxzz666/Mo-Shen`](https://github.com/wwxxzz666/Mo-Shen)
- [`wwxxzz666/PromptTemplates-LLM`](https://github.com/wwxxzz666/PromptTemplates-LLM)
- [`wwxxzz666/Sports-AI-Manager`](https://github.com/wwxxzz666/Sports-AI-Manager)

### 例外说明

以下仓库为 fork 自第三方上游的项目，出于对上游开源协议与作者版权的尊重，保留其原有协议不变：

- [`wwxxzz666/360-JEPA`](https://github.com/wwxxzz666/360-JEPA)（fork，保留原 MIT 协议）
- [`wwxxzz666/ewokos`](https://github.com/wwxxzz666/ewokos)（fork，保留原 Apache-2.0 协议）

---

## 一键批量迁移脚本（`scripts/apply_mitnc.py`）

无需本地 clone，直接通过 GitHub CLI（`gh`）和 Git Data API 为每个仓库生成单个原子提交。

### 前置条件

- Python 3.10+
- 已安装并登录 GitHub CLI（`gh auth login`，需要 `repo` 权限）

### 使用方法

```bash
# 1. 先预览（默认为 dry-run，不会修改任何仓库）
python scripts/apply_mitnc.py

# 2. 实际应用到当前登录账号下所有非 fork、非归档的公开仓库，并同步更新元数据
python scripts/apply_mitnc.py --visibility public --update-metadata --apply

# 3. 排除指定仓库、自定义版权署名
python scripts/apply_mitnc.py \
  --copyright-holder "Your Name" \
  --exclude repo-a,repo-b \
  --update-metadata \
  --apply
```

### 安全机制

- **默认 `dry-run`**：不加 `--apply` 不会写入任何提交。
- **自动跳过 `fork` 和 `archived` 仓库**。
- **第三方版权检测**：如果现有 `LICENSE` 中的版权人不是你（例如导入的第三方 MIT 项目），脚本会自动打印 `WARN` 并跳过，避免误删上游许可声明（如需强制覆盖才显式传 `--force-third-party`）。
- **幂等**：已经包含 `MITNC-1.0` 的仓库自动跳过。
- **元数据同步**（加 `--update-metadata` 时）：
  - `pyproject.toml`：`license = "LicenseRef-MITNC-1.0"` + `license-files = ["LICENSE"]`
  - `package.json`：`"license": "SEE LICENSE IN LICENSE"`
  - `Cargo.toml`：`license-file = "LICENSE"`

---

## 常见问题（FAQ）

**1. 为什么 GitHub 把 `MITNC-1.0` 显示为 `Other`？**  
因为 `MITNC-1.0` 排除了特定主体（Anthropic, PBC），不属于 OSI 定义的开源协议（OSD §5），属于 **source-available** 协议，GitHub 显示 `Other` / `NOASSERTION` 是正常预期。

**2. 独立开发者还可以正常使用这些项目吗？**  
可以。除 Anthropic, PBC 及其关联方/系统外，其他人仍然可以按类 MIT 条款自由使用、修改、分发和商用。

**3. 打包 Python 项目时有什么需要注意的？**  
PEP 639 的 `license = "LicenseRef-MITNC-1.0"` 和 `license-files = ["LICENSE"]` 需要 `setuptools>=77.0.3` 构建环境。

**4. 这是法律建议吗？**  
不是。请结合自身项目情况和上游依赖协议谨慎使用；切勿移除第三方依赖或 fork 的原始许可证声明。

---

## 许可协议

本仓库自身采用 [MITNC-1.0](LICENSE) 协议 © 2026 wwxxzz666。
