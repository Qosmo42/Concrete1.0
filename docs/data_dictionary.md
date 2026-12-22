# 数据字典（Data Dictionary）

数据来源：美国消费者金融保护局（CFPB）消费者投诉数据库公开导出 `complaints.csv`
（官方 zip 压缩包 1.4 GB，解压后 8.9 GB，16,545,376 行、18 列）。
本仓库只保留建模所需字段，并在抽样阶段重命名为 snake_case。

| 字段（仓库内） | 官方字段 | 类型 | 允许空 | 说明与已知问题 |
|---|---|---|---|---|
| `complaint_id` | Complaint ID | string | 否 | 全库唯一；本仓库按它做去重检查与划分清单 |
| `date_received` | Date received | date (ISO) | 否 | 投诉到达 CFPB 的日期，用于时间切分；原始值含时区，截断为前 10 位 |
| `product_raw` | Product | string | 否 | 官方产品大类，**历史上改过名**（征信类有 3 种写法、储蓄账户有 2 种），必须归一 |
| `sub_product` | Sub-product | string | 是 | 二级产品，粒度更细且缺失率高，本项目未使用 |
| `issue_raw` | Issue | string | 是 | 官方问题类型，取值 200+ 个且依赖产品大类；本项目归并为 8 个粗类 |
| `narrative` | Consumer complaint narrative | text | **是（关键）** | 消费者自述，CFPB 已脱敏（`XXXX`、`XX/XX/XXXX`、`{$..}`）；仅约 23% 投诉有叙述 |
| `company` | Company | string | 是 | 被投诉机构；缺失率极低，本项目仅作描述性统计 |
| `state` | State | string | 是 | 消费者所在州；缺失约 4%，不进入模型（避免地域代理变量） |
| `tags` | Tags | string | 是 | 官方标记（如 Servicemember、Older American），缺失率极高 |
| `consent` | Consumer consent provided? | string | 是 | 是否同意公开叙述；决定 `narrative` 是否可得 |
| `submitted_via` | Submitted via | string | 是 | 提交渠道（Web/Referral/Postal 等），存在渠道偏差 |
| `company_response` | Company response to consumer | string | 是 | 公司处置结果，**属于结果变量，禁止作为特征**（泄漏） |
| `timely_response` | Timely response? | string | 是 | 同上，属事后信息 |
| `consumer_disputed` | Consumer disputed? | string | 是 | 该字段官方已停止更新，缺失率极高 |

## 派生字段（由 `src/cfpb_triage/schema.py` 生成）

| 字段 | 取值 | 生成规则 |
|---|---|---|
| `product` | 10 个归一类 | `config.PRODUCT_MAP` 显式映射；未知写法抛 `SchemaError`（不静默归 other） |
| `issue` | 8 个粗类 | `config.ISSUE_MAP` 显式映射，未命中归 `other_issue` |
| `year_month` | `YYYY-MM` | 由 `date_received` 截取，用于月度体量分析 |
| `split` | train / dev / test | 按 `date_received` 落入固定窗口，窗口外样本不进入任何划分 |

## 建模时可用的字段（防泄漏约定）

* **特征**：仅 `narrative`；
* **标签**：`product`（主）、`issue`（次）；
* **禁止作为特征**：`company`、`company_response`、`timely_response`、`consumer_disputed`、
  `consent`、`submitted_via`。前四者是事后信息或处置结果（会在真实部署时不可得），
  后两者与"是否公开叙述"直接相关，使用它们会把抽样偏差学进模型。

## 标签类别（归一后）

产品（10 类）：`credit_reporting`、`debt_collection`、`credit_card`、`deposit_account`、
`money_transfer`、`mortgage`、`student_loan`、`auto_loan`、`small_loan`、`other`。
（阶段二的修订：`Prepaid card` 仅 112 条且阶段一 F1=0，并入 `credit_card`；`Debt or credit management`
归 `other`。2024 年新增写法 `Credit reporting or other personal consumer reports` 已并入 `credit_reporting`。）

问题（8 类）：`credit_report_error`、`debt_collection`、`account_management`、
`billing_dispute`、`payment_trouble`、`servicing`、`application`、`other_issue`。
