# MMW 攻略编辑器工作约定

本仓库负责本地攻略编辑器。涉及内容结构时，先对照审核系统的 [JSON 规范](https://github.com/mmw-devs/mmw-review-system/blob/main/docs/strategy-json-format.md) 和新站的 [内容包读取代码](https://github.com/mmw-devs/xivstrat-site/blob/main/src/modules/guide/content.ts)。发现差异时用样本复现，记录版本和影响。

- 编辑、预览和导出应使用同一份内容。格式处理保留原文、宏空白、图文顺序和引用，不能自动改写技能名、站位、数值或解法。
- 区分本地草稿、候选包、审核通过和站点发布。保存与预览不触发远程投稿。
- 不主动读取或提交 `privacy/`、凭据、个人草稿或未授权素材。测试使用公开样本或合成数据。
- 若任务涉及其他仓库，按该仓库目标分支的规则操作。审核系统的开发与内容分支要求见 [协作规范](https://github.com/mmw-devs/mmw-review-system/blob/main/docs/board-card-spec.md)。不要将归档审核系统的旧实现搬入现行审核仓库。
