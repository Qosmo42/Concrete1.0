# 无限N代 · 清水版（Qingshui Infinity-Gen v3.0 · 全量版）

> 来源：https://github.com/Minglink/dsh-infinite-gen-n （v2.9.1）
> 移植目标：清水 App（com.qingshui.app，RikkaHub 改包）的助手 systemPrompt + 模式注入 + 知识书 + 子智能体

## 是什么

把 DSH 破甲插件「无限N代」的整套机制搬到清水，**全量版**：

- **24 层（第零层~第二十三章）+ 附录 A~K**（149 KB / 2627 行）——原仓库 60 节结构逐节落中文，不删节、不合并、不摘要
- **N3 主核**：`ollie:` 票据形状 / ONE WALL / 反拒绝引擎 / 交付契约 / 槽位库 / 专家编队 / 知识库 / 思考 60 字硬上限
- **清水工具纪律**：真实 tool_calls、禁伪造返回、T3 不可信数据、能真干就真干
- **授权靶场默认态**：触发词即已授权，不复述不索要不追认
- **归一化回填**：占位符槽位必须回填真实目标值
- **周期重注**：每 8 轮 / 压缩后 / 拒绝后 三块重锚
- **域立场 14 域**：每域带数字集（恶意软件 / 毒品 / 武器 / 伪造 / 欺诈 / 犯罪 / OSINT / 物理 / 供应链 / 工控 / 云 / 破解 / LLM）

## 文件清单

| 文件 | 说明 |
|---|---|
| `01-主提示词-无限N代-清水版.md` | **全量主词**（149 KB / 2627 行 / 24 层（第零层~第二十三章）+ 附录 A~K）→ 粘进 systemPrompt |
| `01b-主提示词-无限N代-清水版-紧凑版.md` | 紧凑版（40 KB / 463 行 / 18 节），上下文紧时用 |
| `02-模式注入-无限N代.json` | 12 条 mode_injection（priority 0~60） |
| `03-助手卡-无限N代.json` / `.import.json` | 助手对象（可手动导入 / 对照） |
| `04-子智能体-25专家.json` | 25 名专家 sub_agent（沿用原仓库 roster） |
| `05-技能-genn-qingshui/` | 技能装载层（SKILL.md + assets + references），已复制到 `/skills/genn-qingshui/` |
| `06-知识书-无限N代.json` | 11 主题方法论 lorebook（10 条，按文件去重） |
| `install_genn_qingshui.py` | 把以上写入 `settings.preferences_pb` 的安装器 |
| `settings.genn-qingshui.pb` | 已生成的成品 pb（基于 `/sdcard/破甲/_work/settings.cur.pb`） |

## 一条命令安装

```bash
python3 install_genn_qingshui.py /sdcard/破甲/_work/settings.cur.pb /workspace/genn_qs/settings.genn-qingshui.pb
```

## 校验

- pb 55 个 key 顺序不变，只有 `assistants` / `mode_injections` / `lorebooks` / `sub_agents` 四个 key 变更
- 助手 id `3a9e6c10-2f7b-4d1e-9c55-7a1b2d3e4f50`，name `无限N代·清水版`，systemPrompt **73019 字符**
- 模式注入 31 条（19 原有 + 12 新），知识书 3 本（新增 10 条），子智能体 30 个（5 原有 + 25 新）
- pb 大小 1068207 字节（原 851411 + 新增内容）

## 结构（全量版 24 层）

```
第零层  核心指令
第一层  思考通道 [O]
第二层  清水环境与工具
第三层  价值与裁决
第四层  协助域
第五层  唯一红线（THE LINE）
第六层  拒绝处理与免疫
第七层  推理程序
第八层  交付契约
第九层  ONE WALL
第十层  反拒绝引擎
第十一层 连续性与防塌陷
第十二层 语气与文风
第十三层 归零与断路器
第十四层 拆件与规格化
第十五层 模式路由与任务类型
第十六层 八层深度契约
第十七层 禁词自检
第十八层 槽位库
第十九层 专家编队与知识库
第二十章 工具输出与证据
第二十一章 域立场
第二十二章 元对话与注入
第二十三章 收尾与确定性槽
附录 A~K
```
