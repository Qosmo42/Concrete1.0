# MiniRAG · 本地知识库问答 Demo

一个可以本地运行的中文 RAG（检索增强生成）小应用：导入 TXT / Markdown / PDF，混合检索后带引用回答；没有命中的内容会明确说“不知道”。

![MiniRAG 首页](docs/screenshot-home.png)

![MiniRAG 带引用的回答](docs/screenshot-answer.png)

[62 秒演示视频](docs/MiniRAG-demo.mp4)（[字幕](docs/MiniRAG-demo.srt)）

> 这是用于作品展示和客户 demo 的独立小项目。自带知识库（青禾 CRM 产品手册等）是**虚构示例数据**，不代表任何真实产品。

## 功能

- **文档导入**：TXT、Markdown、PDF；中文 Markdown 文档自动按段落/句子切分，并保留重叠上下文。
- **本地嵌入**：`Xenova/bge-small-zh-v1.5`（约 25MB，量化版）本机运行；模型只读取本机文档，不上传。
- **混合检索**：SQLite FTS5 trigram 关键词检索 + 本地向量余弦相似度，使用 RRF（倒数排名融合）合并。
- **多子问题检索**：像“企业版多少钱？支持私有化部署吗？”这样的复合问题会被拆成两个子问题分别召回，再融合并做子问题保底，避免一个分句“淹没”另一个分句。
- **带引用回答**：答案中的 `[1]` 对应具体文档与片段；右侧面板展示问题拆分、关键词/向量召回和 RRF 融合过程。
- **可降级**：没有配置模型 API Key 时会退回“仅检索”模式；向量模型加载失败时退化为关键词检索。
- **可评测**：自带 10 个中文检索问题，`npm run eval` 输出 hit@1、hit@3、MRR。
- **无构建前端**：原生 HTML / CSS / JS，页面由 Node 的 `http` 模块直接提供。

## 技术栈

- Node.js 24（使用内置 `node:sqlite`、`fetch`）
- `@huggingface/transformers` + `bge-small-zh-v1.5` 本地向量模型
- SQLite FTS5（trigram）全文索引
- `pdf-parse` 解析 PDF 文本
- 任意 OpenAI 兼容的 Chat Completions 接口（默认 DeepSeek）

## 快速开始

需要 Node.js 24+。

```bash
npm install
cp .env.example .env
# 编辑 .env，填入 LLM_API_KEY（DeepSeek 或其他 OpenAI 兼容服务）
npm start
```

打开 <http://127.0.0.1:8787>。首次启动会自动导入 `data/seed/` 下的示例文档，并下载本地嵌入模型（经 hf-mirror，约 25MB）。

如果本机已经使用 OpenHarness，可以直接复用它的嵌入模型缓存，避免重复下载：

```powershell
$env:EMBED_CACHE = "C:\Users\你的用户名\.openharness\models"
npm start
```

没有模型 Key 也能先跑起来：页面和检索过程都可看，回答区会返回检索到的原文片段。

### 常用命令

```bash
npm start          # 启动 Web 服务（默认 127.0.0.1:8787）
npm run seed       # 清空并重新导入 data/seed 示例文档
npm run eval       # 运行检索评测（不需要 API Key）
npm test           # 单元测试（8 个）
```

## 配置

| 变量 | 默认值 | 说明 |
|---|---|---|
| `LLM_API_KEY` | 无 | 模型 API Key；不填则仅返回检索结果 |
| `LLM_BASE_URL` | `https://api.deepseek.com` | OpenAI 兼容接口地址（含 `/v1` 的地址请填完整前缀） |
| `LLM_MODEL` | `deepseek-chat` | 生成模型 |
| `EMBED_CACHE` | `./data/model-cache` | 本地嵌入模型缓存目录 |
| `HF_ENDPOINT` | `https://hf-mirror.com/` | 模型下载镜像 |
| `RAG_DB` | `./data/rag.db` | SQLite 数据库路径 |
| `PORT` | `8787` | HTTP 端口 |
| `RAG_DISABLE_EMBED` | 未设置 | 设为 `1` 时只用关键词检索，不加载向量模型 |
| `RAG_MIN_SIM` | `0.38` | 向量召回的最低余弦相似度 |

## 架构

```
浏览器（原生 HTML/CSS/JS）
   │  POST /api/docs、POST /api/ask、GET /api/state
   ▼
Node.js HTTP 服务（src/server.mjs）
   │
   ├─ PDF 文本提取（pdf-parse）
   ├─ 分块（src/chunk.mjs，约 420 字，80 字重叠）
   ├─ 嵌入（src/embed.mjs：bge-small-zh-v1.5，本地 ONNX）
   └─ 检索与生成（src/rag.mjs）
        ├─ SQLite FTS5 trigram（关键词）
        ├─ 向量余弦（语义）
        ├─ RRF 融合 + 多子问题保底
        └─ 拼装引用上下文 → OpenAI 兼容 Chat Completions
```

存储结构：

- `documents`：导入的文档原文；
- `chunks`：分块内容与 512 维向量（BLOB）；
- `chunks_fts`：FTS5 trigram 索引，随插入/删除同步。

## HTTP 接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/state` | 文档列表、统计、模型与向量状态 |
| POST | `/api/docs` | `{ "name": "faq.md", "text": "..." }` 或 PDF 的 `{ "name": "faq.pdf", "base64": "..." }` |
| DELETE | `/api/docs/:id` | 删除文档及其分块 |
| POST | `/api/ask` | `{ "question": "企业版多少钱？" }`，返回答案、引用与检索过程 |
| POST | `/api/reset` | 清空并恢复示例知识库 |

## 检索评测

评测问题在 `data/eval.json`，只评估检索是否把正确文档召回到前三名（不依赖生成模型）：

```text
hit@1 = 70.0%  hit@3 = 100.0%  MRR = 0.833
```

（10 个问题，示例知识库。开启向量模型时结果如上；设置 `RAG_DISABLE_EMBED=1` 可对比纯关键词检索。）

## 设计说明

- **为什么用 SQLite FTS5 而不是 Elasticsearch**：单机小知识库不需要额外服务；trigram 分词对中文子串比较友好。
- **为什么把关键词和向量都保留**：专有名词、型号、金额适合关键词，改写后的口语问题适合向量；RRF 让两边各自贡献排名。
- **为什么拆子问题**：一个复合问题里两个分句的“最佳片段”可能完全不同；只在全量候选上做 RRF 时，命中更多分句的那一类文档会占满名额。拆开后每个子问题保留自己的最佳结果，再融合，能稳定覆盖两部分。
- **为什么引用**：RAG 最容易出的问题是“看似合理但没依据”；把每个分块的文档名、序号和原文直接展示给用户，方便核对。
- **为什么不做流式**：这个 demo 优先展示检索链路和引用；生产化时可以再加 SSE、重排和权限过滤。

## 已知限制

- 单用户、本地小规模场景；没有账号、权限和租户隔离。
- PDF 只提取文本，不处理扫描件 OCR、复杂表格和版面还原。
- 没有提交 Cross-Encoder 重排；检索效果主要靠混合召回和查询拆分。
- 生成质量取决于所配置的模型；模型服务商能看到命中的文档片段。
- 示例知识库和评测问题都是为演示构造的，不代表真实业务效果。

## 目录

```text
src/server.mjs      HTTP 服务与接口
src/rag.mjs         存储、分块入库、混合检索、生成
src/chunk.mjs       分块、trigram 查询、RRF、子问题拆分（纯函数）
src/embed.mjs       本地向量模型加载
src/env.mjs         .env 读取
public/             前端页面
data/seed/          示例知识库（虚构数据）
data/eval.json      检索评测问题
scripts/            seed / eval
test/               单元测试
```

## License

[MIT](LICENSE)
