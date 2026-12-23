# maggot-sci-skill

给 Codex 使用的中文学术检索技能。可以只用 Web of Science 查作者成果，也可以结合 OpenAlex、论文原文和本地 Zotero 梳理研究脉络。支持在没有 API 密钥的情况下离线核对导出文件。

## 使用

将仓库目录放进所用客户端的技能目录，或放入个人知识库的 Skills 目录并按路径加载 [SKILL.md](SKILL.md)。客户端发现技能后可直接发出以下请求。

> 用 $maggot-sci-skill 仅在 WoS 核对某作者的最高被引文章，记录同名排除依据、检索日期和被引口径。

> 用 $maggot-sci-skill 调研机器学习势能面的最新进展，沿参考文献追溯方法来源，区分直接引用与独立复现。把有待核实的比较单列。

实际检索需要当前环境可访问相应平台。技能不提供机构账号、API 密钥或订阅权限。查询与入库可以分开执行。

[离线工具与输入格式](references/offline.md) · [检索策略](references/search.md) · [证据核验](references/evidence.md) · [文献归档](references/library.md)

代码和文档采用 MIT 许可证。
