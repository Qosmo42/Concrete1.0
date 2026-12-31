# 🎂 Birthday Reminder Actions

零成本、免服务器的**自动生日邮件提醒工具**，基于 **Python 标准库 + GitHub Actions** 实现。

![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white)
![GitHub Actions](https://img.shields.io/badge/GitHub%20Actions-Free-2088FF?logo=github-actions&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-green)

## 特性

- **完全免费**：依赖 GitHub Actions 免费额度，每天运行仅十余秒，每月耗时不足 10 分钟。
- **零依赖**：纯 Python 标准库，无需 `pip install`；农历转换由内置的精简模块完成（见 `vendor/`）。
- **真·农历提醒**：填写 `lunar` 字段后，提醒会**每年按农历日期自动换算成当年公历**，不再只是显示备注。
- **隐私安全**：公开仓库也可安全使用——真实名单通过 GitHub Secret `BIRTHDAYS_JSON` 注入，代码库内仅保留示例数据。
- **双时段提醒**：默认在北京时间每天 **00:00**（当天）和 **09:00**（提前 3 天）自动检查；两个时段可分别开关。
- **闰日兜底**：2 月 29 日出生的朋友，在非闰年默认按 2 月 28 日提醒（可关闭）。
- **多邮箱支持**：默认支持 QQ 邮箱，也支持通过配置项切换 163、Gmail 等任意 SMTP SSL 邮箱。
- **多收件人**：`TO_EMAIL` 支持英文逗号分隔多个收件地址。

## 快速部署

1. **Fork 本仓库**（或新建仓库上传全部文件）。
2. **获取邮箱 SMTP 授权码**（以 QQ 邮箱为例）：
   - 打开 QQ 邮箱 → 设置 → 账号与安全 → 开启 **POP3/SMTP 服务** → 生成 16 位授权码。
3. **配置 GitHub Secrets**：进入仓库 `Settings` → `Secrets and variables` → `Actions` → `New repository secret`：

| Secret 名称 | 必填 | 说明 |
| --- | --- | --- |
| `SMTP_EMAIL` | 是 | 发件邮箱地址（如 `your_id@qq.com`） |
| `SMTP_PASSWORD` | 是 | 邮箱 SMTP 授权码（不是登录密码） |
| `BIRTHDAYS_JSON` | 是 | 真实生日名单 JSON（见下方格式示例） |
| `TO_EMAIL` | 否 | 收件邮箱，多个用 `,` 分隔；不填默认发给 `SMTP_EMAIL` |
| `SMTP_HOST` | 否 | SMTP 服务器，默认 `smtp.qq.com` |
| `SMTP_PORT` | 否 | SMTP SSL 端口，默认 `465` |
| `ADVANCE_DAYS` | 否 | 提前提醒天数，默认 `3` |
| `SENDER_NAME` | 否 | 发件人显示名称，默认 `生日提醒助手` |
| `SEND_TODAY` | 否 | 是否开启当天 00:00 提醒，`true`/`false`，默认 `true` |
| `SEND_ADVANCE` | 否 | 是否开启提前 3 天 09:00 提醒，`true`/`false`，默认 `true` |
| `LEAP_FEB29_FALLBACK` | 否 | 闰日生日在非闰年是否按 2 月 28 日提醒，默认 `true` |

### `BIRTHDAYS_JSON` 格式示例

```json
[
  {"name": "张三", "solar": "2005-01-15", "lunar": ""},
  {"name": "李四", "solar": "2005-06-28", "lunar": "五月廿二"},
  {"name": "王五", "solar": "2004-02-29", "lunar": ""},
  {"name": "赵六", "solar": "2006-01-28", "lunar": "腊月初六"}
]
```

- `solar`：**必填**，公历出生日期 `YYYY-MM-DD`，用于计算年龄，也是未填农历时的提醒依据。
- `lunar`：**可选**，农历生日。填写后**按农历提醒**（每年自动换算），支持的写法：
  - 中文：`腊月初六`、`正月初一`、`五月廿二`、`闰五月初五`
  - 数字：`6-1`、`06-01`、`闰06-01`
  - 留空：按 `solar` 公历日期提醒。
- 同一天多人过生日会自动合并成一封邮件。

4. **一键测试**：进入仓库 `Actions` → 选择 `Daily Birthday Reminder` → 点击 `Run workflow` → 保持 `test` 模式运行，几十秒后即可收到测试邮件。

## 常见邮箱 SMTP 参数

| 邮箱 | `SMTP_HOST` | `SMTP_PORT` |
| --- | --- | --- |
| QQ 邮箱 | `smtp.qq.com` | `465` |
| 163 邮箱 | `smtp.163.com` | `465` |
| Gmail | `smtp.gmail.com` | `465` |

## 本地测试

```bash
python birthday_reminder.py test --dry-run
python birthday_reminder.py today --dry-run
python birthday_reminder.py advance --dry-run
```

## 重要说明

- ⚠️ **定时任务可能被 GitHub 自动暂停**：GitHub 会在仓库 **60 天无任何活动**后自动禁用 `schedule` 定时任务，表现为"到点不通知"。请定期向仓库提交一次改动（哪怕只是改个 README），或在 Actions 页面手动恢复工作流。这不是权限配置错误。
- GitHub Actions 的 `schedule` 定时任务偶尔会有几分钟到十几分钟延迟，属于正常现象。
- 农历换算支持 **1900–2099 年**；闰月生日在当年没有对应闰月时，会退回到同名普通月份提醒。
- 若你把仓库设为 **Public**，请确认没有把真实的 `birthdays.json` 或任何邮箱地址、授权码提交到代码历史中。

## License

[MIT](./LICENSE) — 内置农历模块 `vendor/lunar_calendar.py` 使用公开历法数据表（事实数据），算法为本项目原创，与 MIT 许可兼容。
