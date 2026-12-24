# 猎看Agent客服系统（AIChat）迭代方案：自动 FAQ 沉淀与留资话术自进化闭环

> 文档版本：v1.0  
> 适用项目：猎看Agent客服系统 / AIChat（`AI客服系统`）  
> 关联代码文件：
> - 数据库迁移与模型：[015_conversation_evolution_flywheel.sql](../apps/api/src/db/migrations/015_conversation_evolution_flywheel.sql)、[schema.ts](../apps/api/src/db/schema.ts)
> - AI 提炼与正反对比引擎：[evolution_coach.py](../apps/ai-engine/app/evolution_coach.py)、[faq_pipeline.py](../apps/ai-engine/app/faq_pipeline.py)、[main.py](../apps/ai-engine/app/main.py)
> - 后台自动巡检与人机协同提案服务：[evolution.service.ts](../apps/api/src/modules/evolution.service.ts)、[evolution.controller.ts](../apps/api/src/modules/evolution.controller.ts)、[faq.service.ts](../apps/api/src/modules/faq.service.ts)、[faq-docs.controller.ts](../apps/api/src/modules/faq-docs.controller.ts)
> - 管理中台前端联动：[PromptEvolutionTab.tsx](../apps/console/src/components/PromptEvolutionTab.tsx)、[PromptsPage.tsx](../apps/console/src/pages/PromptsPage.tsx)、[FaqsPage.tsx](../apps/console/src/pages/FaqsPage.tsx)、[InboxPage.tsx](../apps/console/src/pages/InboxPage.tsx)、[LeadsPage.tsx](../apps/console/src/pages/LeadsPage.tsx)、[OverviewPage.tsx](../apps/console/src/pages/OverviewPage.tsx)

---

## 1. 核心架构原则（借鉴全球顶级标杆）

1. **事实归 FAQ、策略归话术（Intercom Fin Guidance 范式）**：客户对话中的客观业务问答自动进入 FAQ 待审池（无人值守后台巡检强制落入 `pending_review` / `pending_approval` 经管理员审核后发布，绝不零点击直发公网）并反哺向量知识库；破冰节奏、利益钩子、异议降压安抚则进入结构化提示词与站点营销建议池，避免提示词膨胀与过期事实幻觉。
2. **静默完结自动巡检（Decagon Watchtower 范式）**：不依赖坐席手动点击「已解决」；系统后台每 5 分钟自动扫描已留资（满 10 分钟静默窗）与自然完结（满 30 分钟静默且有效互动 >= 2 轮）的未分析会话，严格遵循租户与站点自动提炼开关（`moduleEnabled` / `autoTriggerOnResolve` / `faqEnabled`），全自动深度脱敏沉淀。
3. **三类留资归因与正反对比防偏差（Cresta + Gong 范式）**：
   - `human_closer_win`（真人坐席实质介入应答并促成留资）：最高优先级教学样本，将真人销冠应答结构反哺给 AI；
   - `agent_persuaded`（AI 答疑/化解顾虑促成留资）：高价值正向样本，纳入同站点「已留资 vs 聊完未留资」正反对比（自动剔除标为 `invalid` 的无效线索）；
   - `spontaneous_high_intent`（访客首轮直留联系方式）：仅沉淀买家 FAQ，不生成话术改写建议，彻底规避幸存者偏差。
4. **管理员拍板、沙盒 A/B 回测与字段级外科手术式回滚（Braintrust + Sierra Guardrail 范式）**：
   - 护栏红线锁定（禁止弱化 `guardrailPrompt`、禁止注入未授权外链或绝对化违规承诺、严格校验各字段长度上限）；
   - 每条建议仅瞄准单个目标字段（`leadGuidePrompt` / `objectionHandling` / `knowledgePrompt` / `outputStylePrompt` / `rolePrompt` / `valueHook` / `highIntentKeywords` / `leadTriggerTiming`），支持真实访客原话双栏 A/B 沙盒回测、全局或多站共享模板一键派生站点专属副本（同站多条建议顺序采纳自动复用派生模板并无损 Rebase 追加）、采纳后 7 日留资率环比追踪与字段级精准撤回回滚。
