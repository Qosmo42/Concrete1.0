# 猎看Agent客服系统（AIChat）FAQ 前台三页 UI 迭代与主题发版 SOP

## 1. 主题目录与必需文件契约
每个 FAQ 前台主题包均为沙箱化 Handlebars 模板 + 静态资源目录（无服务端 JS 执行，零 RCE 风险，100% SSR SEO/GEO 友好）：
```text
<theme-dir>/
├── theme.json            # 必填：themeKey, name, version, description
├── layout.hbs            # 必填：公共 HTML 壳（必须包含 <title>、canonical、{{{body}}}、SEO JSON-LD 与静态资源引入）
├── home.hbs              # 必填：FAQ 首页（搜索 Hero + 热门词 + 分类宫格 + 热门问题 + 最近更新 + 客服引导）
├── list.hbs              # 必填：FAQ 列表页（面包屑 + 分类/标签筛选 + 搜索 + 排序 + 服务端分页）
├── detail.hbs            # 必填：FAQ 详情页（面包屑 + TL;DR 直答 + Markdown 正文 + TOC 目录 + 反馈 + 相关推荐 + 上下篇）
├── unavailable.hbs       # 必填：站点关闭前台且选择维护页时的提示模板
├── partials/             # 可选：公共局部片段（*.hbs，自动注册为 {{> name}}）
└── assets/               # 静态资源（portal.css, portal.js, 图片等），模板中统一用 {{assetUrl "portal.css"}} 引用以自动破缓存
```

## 2. 模板核心变量与安全 Helpers
- **公共上下文**：`pageType` (`home|list|detail|unavailable`)、`site` (`portalTitle, portalSubtitle, name, themeColor, logoUrl, homeUrl, footerText, headerLinks, embedWidget, siteKey`)、`seo` (`title, description, keywords, canonicalUrl, robots, ogType, jsonLd, prevUrl, nextUrl`)、`paths`、`customCss`。
- **首页 (`home`)**：`home.totalFaqs`、`home.categories[]` (`name, count, url`)、`home.hotKeywords[]` (`keyword, url`)、`home.featuredFaqs[]`、`home.recentFaqs[]`。
- **列表页 (`list`)**：`list.query`、`list.activeCategory`、`list.activeTag`、`list.sort`、`list.sortUrls` (`hot, newest, helpful`)、`list.categories[]`、`list.popularTags[]`、`list.items[]`、`list.pagination` (`page, totalPages, hasPrev, hasNext, prevUrl, nextUrl, pages[]`)。
- **详情页 (`detail`)**：`detail.question`、`detail.summary`、`detail.answerHtml`（请用三花括号 `{{{detail.answerHtml}}}` 输出已消毒的 HTML）、`detail.toc[]` (`id, level, text`)、`detail.keywords[]`、`detail.relatedFaqs[]`、`detail.prevFaq`、`detail.nextFaq`、`detail.helpfulYes`、`detail.helpfulNo`。
- **双模式路径 Helpers（严禁硬编码 /faq/ 或 /p/）**：
  - `{{homeUrl}}`、`{{listUrl}}`、`{{sitemapUrl}}`
  - `{{detailUrl slug}}`、`{{categoryUrl category}}`、`{{tagUrl keyword}}`
  - `{{assetUrl "portal.css"}}`（自动附加 `?v=<releaseNo>` 破缓存）
  - 逻辑与格式：`eq`、`ne`、`gt`、`and`、`or`、`not`、`len`、`excerpt`、`formatDate`、`safeUrl`、`safeColor`、`jsonLd`。

## 3. AI 迭代改造标准流程（无需克隆整个后端仓库）
1. **核对状态与主题**：
   ```bash
   omnidesk auth status --json
   omnidesk faq-portal themes --json
   ```
2. **拉取线上主题源码到本地工作区**：
   ```bash
   omnidesk faq-portal pull --theme default --out ./faq-ui-work --json
   ```
3. **修改 UI 与交互**：编辑 `home.hbs` / `list.hbs` / `detail.hbs` / `layout.hbs` / `assets/portal.css` / `assets/portal.js`；务必保留 `<title>`、`canonical`、`jsonLd`、`{{{detail.answerHtml}}}` 及 `data-faq-slug` 反馈容器。
4. **本地热预览（可选）**：
   ```bash
   omnidesk faq-portal preview --dir ./faq-ui-work --site <siteKey> --port 4175
   ```
5. **契约与 4 页冒烟试渲染预检**：
   ```bash
   omnidesk web deploy --target faq-portal --theme <themeKey> --dir ./faq-ui-work --dry-run --json
   ```
6. **零停机推送上线（默认主题用 `default`，单站专属主题用如 `brand-a`）**：
   ```bash
   omnidesk web deploy --target faq-portal --theme <themeKey> --dir ./faq-ui-work --note "说明本次 UI 改造内容" --json
   ```
7. **如为新建站点专属主题，绑定到目标站点**：
   ```bash
   omnidesk sites faq-config set <siteId> --theme <themeKey> --json
   ```
8. **异常秒级回滚**：
   ```bash
   omnidesk web releases --target faq-portal --theme <themeKey> --json
   omnidesk web rollback <上一稳定releaseNo> --target faq-portal --json
   ```
