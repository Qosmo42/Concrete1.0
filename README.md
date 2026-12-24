# 乡村特色农产品产销信息管理系统

面向乡村特色农产品产销场景的 Web 管理系统（毕业设计项目）。

系统覆盖农户档案、农产品品类、产地信息、供货登记、采购意向、订单记录、库存管理、助农公告等业务模块，并集成 **AI 大模型** 能力：助农问答、智能定价、带货文案、供需匹配和经营分析报告。

## 功能亮点

- **工作台**：统计卡片 + 订单趋势 / 品类分布 / 库存状态 / 意向状态图表
- **供货登记**：上架审核、AI 智能定价、AI 带货文案
- **采购意向**：AI 供需智能匹配（算法粗排 + 大模型精排）
- **订单记录**：状态流转、发货自动校验并扣减库存、取消自动回补库存
- **库存管理**：出入库调整、预警阈值
- **数据分析**：ECharts 可视化 + AI 经营分析报告
- **数据导出**：多个业务模块支持 CSV（UTF-8 BOM）导出
- **操作日志**：登录、增删改、审核、库存调整、AI 调用等操作留痕
- **个人中心**：修改个人资料和登录密码
- **AI 助手**：全站浮动聊天窗，支持流式输出和 Markdown 渲染
- **AI 设置**：在管理员后台配置服务商、接口地址、模型和 API Key
- **安全控制**：图形验证码登录、角色权限、引用校验

## 技术栈

- Python 3.10+ / Flask 3
- SQLAlchemy / Flask-SQLAlchemy / SQLite
- Vue 3 / Element Plus / ECharts（本地静态资源）
- OpenAI 兼容大模型接口（默认 DeepSeek，也支持其他兼容服务）

## 快速开始

### Windows 一键启动

1. Clone 项目：

```powershell
git clone https://github.com/Bendta-JST/rural-agri-system.git
cd rural-agri-system
```

2. 双击 `start.bat`。脚本会自动创建 `.venv`、安装依赖、初始化演示数据库并启动服务。

3. 打开 <http://127.0.0.1:5000>。

### 手动启动

```powershell
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
.venv\Scripts\python init_db.py       # 仅首次运行；会重建演示数据库
.venv\Scripts\python app.py
```

Linux / macOS 下可使用：

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python init_db.py
python app.py
```

> `init_db.py` 每次执行都会重建演示数据库 `agri.db`，如果已经在页面里录入了自己的数据，请不要重复执行。

## 演示账号

| 角色 | 账号 | 密码 |
| --- | --- | --- |
| 管理员 | admin | admin123 |
| 农户 | farmer1 / farmer2 | 123456 |
| 采购商 | buyer1 / buyer2 | 123456 |

这些账号仅用于本地演示。部署到公网前请修改默认密码。

## 接入真实大模型

管理员登录后进入 **AI 设置**，填入 API Key，点击“测试连接”，保存即可。API Key 会保存在本机的 `config.json` 中，该文件已被 `.gitignore` 排除，不会提交到 Git。

也可以复制配置示例：

```powershell
copy config.example.json config.json
```

然后编辑 `config.json` 填写自己的 Key。

系统默认对接 DeepSeek 的 OpenAI 兼容接口，也支持其他兼容服务（智谱 GLM、通义千问、Kimi、本地 Ollama 等），只需修改接口地址和模型名。未配置 API Key 时，系统会进入离线演示模式，使用内置算法和模板生成结果，保证演示不依赖外网。

## 数据与文档

- [数据库设计](docs/数据库设计.md)
- 示例农户、订单、采购商等数据均为虚构演示数据
- `agri.db` 由 `init_db.py` 在本地生成，不纳入 Git
- 本仓库只包含项目代码、使用说明和数据库设计文档；不包含毕业论文、学生个人信息、论文图表等其他毕业设计材料

## 项目结构

```text
app.py              Flask 应用入口
models.py           数据模型
routes_api.py       业务 API
routes_ai.py        AI API
ai_service.py       大模型调用与离线演示逻辑
init_db.py          初始化演示数据库
static/             前端静态资源与第三方库
templates/          HTML 模板
docs/               项目文档
requirements.txt    Python 依赖
config.example.json AI 配置示例（不含 Key）
start.bat           Windows 一键启动脚本
```

## 开源与安全说明

- `.env`、`config.json`、`agri.db`、`.venv/`、`__pycache__/` 等本地配置和运行产物已加入 `.gitignore`
- `config.json` 可能包含你的大模型 API Key，**不要提交**
- `SECRET_KEY` 未设置时，程序会在每次启动时随机生成；如需固定登录态，请通过环境变量设置：`set SECRET_KEY=你的随机长字符串`（PowerShell 可用 `$env:SECRET_KEY="..."`）
- 当前为毕业设计 / 演示项目，使用 Flask 开发服务器和 SQLite；生产部署前请补充：WSGI 服务、反向代理、HTTPS、MySQL、限流、日志与监控、密码策略等
- 本项目采用 MIT License，第三方前端库遵循各自许可证
