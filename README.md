# 凡人修仙传：青元剑诀

> 基于最新 **Three.js `0.188.0` WebGPU + TSL（Three Shading Language）+ `RenderPipeline` Bloom 后处理** 构建的 3D 国风仙侠动作修仙游戏，支持不支持 WebGPU 的环境自动平滑降级至 **WebGL 2**。

---

## 核心玩法与技术亮点

### 渲染与着色架构
- **Three.js r188 WebGPU / TSL 原生管线**：采用 `three/webgpu`（`WebGPURenderer`、`RenderPipeline` 与全套 `NodeMaterial`）与 `three/tsl` 节点着色器编写，不依赖传统 GLSL `ShaderMaterial`，双后端（WebGPU / WebGL 2）零报错一致运行。
- **后处理与画质档位**：集成 `RenderPipeline` + `pass` + `BloomNode` 泛光链路，支持运行时开关 Bloom 与「极清 / 均衡 / 流畅」三档画质切换，异常时自动回退至直接渲染。
- **纯 Web Audio 仙侠合成音效**：内置五声音阶古筝环境音与 16 种法宝、剑鸣、御风、雷劫、采药实时合成音效，零外部音频依赖。

### 仙侠大世界与四大秘境
- **黄枫谷主峰玉台**：汉白玉八卦聚灵阵盘、宗门飞檐牌坊、传功石碑与高空浮空仙山云海（安全区，高灵气浓度）。
- **青竹灵林**：大规模 `InstancedMesh` 翠竹林与林间灵草秘谷。
- **碧波灵潭**：TSL 动态灵波纹水面、悬崖飞瀑、浮莲荷叶与妖狼巡游之地。
- **血色禁地祭坛**：玄黑残柱、旋转血煞禁制法阵，盘踞血煞傀儡与最终 BOSS **千年墨蛟王**。
- **全套 TSL 环境着色**：高度/坡度混合仙山岩苔材质、翻涌动态云海、灵泉水面、发光八卦/血煞法阵及随渡劫实时压暗的九霄天象穹顶。

### 角色建模、修仙与战斗系统
- **雕塑级 3D 角色与妖兽**：国漫比例韩立（青玉莲花发冠、丝绸道袍菲涅尔光、腰间发光掌天瓶、飘逸长发与披帛、环身青竹蜂云剑阵），以及血瞳妖狼、玄铁魔核血煞傀儡、26 节黑曜石龙鳞的 **千年墨蛟王**（含半血二阶段「妖丹暴走」狂暴演出）。
- **八阶修仙境界与九霄雷劫**：炼气初期 → 炼气中期 → 炼气后期 → 炼气大圆满 → 筑基初期 → 筑基中期 → 筑基后期 → 结丹初期；大境界突破引动四重九霄天雷渡劫，成功后飞剑数量上限逐步解锁至 72 柄。
- **掌天瓶绿液与灵草催熟**：采集霓裳草、天灵果、千年灵芝，使用掌天瓶绿液催熟灵草为千年灵药或直接凝练修为。
- **七大法宝神通**：青竹剑气、神风闪避、青竹蜂云剑、符宝·金光砖、青元剑盾、辟邪神雷、大庚剑阵。
- **国风水墨金箔 HUD**：境界灵力盘、掌天瓶充能按钮、四步修仙主线追踪、八卦罗盘实时小地图、3D 投影伤害飘字、BOSS 专属双阶段血条。

---

## 操作按键表

| 按键 | 功能说明 |
| --- | --- |
| `W` `A` `S` `D` / 方向键 | 角色移动（按住 `Shift` 疾行加速） |
| 鼠标右键拖拽 / `Q` / `E` | 旋转视角；鼠标滚轮缩放镜头 |
| `Space` | 跳跃；御剑飞行时爬升高度 |
| `Ctrl` / `X` | 御剑飞行时降低高度 |
| 鼠标左键 | **青竹剑气**（三段连击挥斩） |
| 鼠标右键轻击 / `V` / 短按 `Shift` | **神风闪避**（高速位移与短暂无敌） |
| `1` | **青竹蜂云剑**（环身飞剑齐射追踪） |
| `2` | **符宝·金光砖**（巨型金砖砸落范围击退） |
| `3` | **青元剑盾**（凝结护体剑盾并微弱回灵） |
| `4` | **辟邪神雷**（引动九霄金雷劈落妖邪） |
| `R` | **大庚剑阵**（绝学剑阵范围持续绞杀） |
| `F` | 切换 **御剑飞行** |
| `C` | 切换 **打坐吐纳**（加速回复气血、法力并聚气修为） |
| `E` | 交互（采集附近灵草 / 参悟传功石碑 / 聚灵阵吐纳） |
| `G` | 催动 **掌天瓶绿液**（催熟附近灵草或直接吸收修为） |
| `B` | 尝试 **突破境界 / 引动天劫渡劫** |

---

## 本地启动与构建

需要 **Node.js 20+** 与支持 WebGPU 或 WebGL 2 的现代浏览器（推荐最新版 Chrome / Edge）。

```bash
# 1. 安装依赖
npm install

# 2. 编译全套 Sculta 参数化 3D 资产（自动生成 public/assets/sculta/*.glb 与 src/assets/scultaManifest.ts）
npm run build:assets
#    如需导出 4 视角预览 PNG，可运行：
npm run render:assets

# 3. 启动开发服务器（自动执行 build:assets，默认 http://localhost:5173）
npm run dev

# 4. TypeScript 类型检查
npm run typecheck

# 5. 生产环境打包与本地预览
npm run build
npm run preview
```

---

## 目录结构概览

```text
fanren/
├── index.html                        # 页面入口与 SVG 青元剑图标
├── package.json                      # 项目依赖与脚本（Three.js 0.188 + sculta-3d + Vite 8 + TS 7）
├── tsconfig.json                     # TypeScript 严格模式配置
├── vite.config.ts                    # Vite 构建配置
├── scripts/
│   └── build-sculta.mjs              # Sculta-Pipe -> GLB 严密流形校验与构建脚本
├── sculta/                           # 43 个参数化 Sculta-Pipe (.sculta) 源码资产
│   ├── architecture/                 # 黄枫谷玉台、牌坊、观星亭、石碑、灵潭与血色祭坛建筑（18）
│   ├── landscape/                    # 青石踏板、悬崖苔岩、浮空仙山、丹顶灵鹤与宗门飞舟（8）
│   ├── flora/                        # 实例化青竹、黄枫/苍松与太湖奇石（6）
│   └── items/                        # 灵草、掌天瓶、青竹蜂云剑、玉冠/玉佩/带扣、金光砖、魔珠与巨刃（11）
├── public/assets/sculta/             # 编译生成的 43 个 glTF 2.0 (.glb) 模型资产
└── src/
    ├── main.ts                       # 主入口、模块装配、Sculta 预加载与调试接口挂载
    ├── assets/
    │   ├── ScultaAssetLibrary.ts     # Sculta GLB 预加载、NodeMaterial 升级、共享克隆与 InstancedMesh 合并
    │   └── scultaManifest.ts         # 构建自动生成的强类型 Sculta 资产清单
    ├── types/
    │   └── game.ts                   # 境界、技能、实体、事件与子系统契约定义
    ├── core/
    │   ├── Engine.ts                 # WebGPURenderer + RenderPipeline Bloom + WebGL 2 降级
    │   ├── EventBus.ts               # 强类型全局事件总线
    │   ├── GameState.ts              # 境界表、主线任务链与核心数值状态管理
    │   └── AudioSystem.ts            # 纯 Web Audio 五声音阶仙侠合成音效系统
    ├── world/
    │   ├── WorldManager.ts           # 四大仙侠区域、灵草采集与掌天瓶催熟管理
    │   ├── shaders.ts                # TSL 山体、云海、灵潭、法阵与天象节点着色器
    │   ├── TerrainMath.ts            # 地形高度统一数学函数（渲染与物理零偏差）
    │   ├── TerrainBuilder.ts         # 连续山谷地形、Sculta 玉阶山道与飞瀑崖石构建
    │   ├── SkyAndClouds.ts           # 天空穹顶、动态云海与 Sculta 浮空仙山/灵鹤/飞舟
    │   ├── SectArchitecture.ts       # 基于 Sculta 资产装配的黄枫谷、灵潭与血色祭坛地标
    │   └── SpiritFlora.ts            # Sculta 实例化青竹灵林、灵树、奇石与 15 株 3D 发光灵草
    ├── entities/
    │   ├── HanLiModel.ts             # 韩立 3D 雕塑模型、骨骼动画与 Sculta 掌天瓶/玉冠/玉佩/带扣
    │   ├── HanLiMaterials.ts         # 韩立 TSL 丝绸/青玉/鎏金节点材质
    │   ├── MonsterModels.ts          # 千年墨蛟王、血瞳妖狼与血煞傀儡（含 Sculta 血煞巨刃）
    │   └── EnemyManager.ts           # 妖兽巡逻/追击/攻击 AI 与 BOSS 二阶段控制
    ├── combat/
    │   ├── PlayerCombatManager.ts    # 角色控制、御剑相机、7 大技能、渡劫与战斗总控
    │   ├── VfxManager.ts             # 剑气、飞剑、Sculta 金光砖/血煞魔珠、神雷与剑阵特效
    │   └── VfxMaterials.ts           # Sculta 青竹蜂云剑装配与法宝/技能 TSL 发光着色器材质
    └── ui/
        ├── HudManager.ts             # 主 HUD 总控（气血/法力/修为、技能栏、状态面板）
        ├── TitleScreen.ts            # 国风仙侠开场标题页
        ├── Minimap.ts                # 八卦罗盘实时小地图
        ├── FloatingText.ts           # 3D→2D 投影伤害飘字、渡劫提示与系统吐司
        ├── Modals.ts                 # 胜利/陨落/帮助/画质弹窗
        ├── icons.ts                  # 内联 SVG 法宝与境界图标集
        └── styles.css                # 水墨青绿金箔视觉样式表
```

---

## 技术栈

- **3D 渲染**：Three.js `0.188.0`（`three/webgpu`、`three/tsl`、`BloomNode`）
- **3D 资产建模**：[Sculta](https://github.com/wrong-nebula/sculta) (`sculta-3d` `^0.4.7` WASM，Sculta-Pipe → 严密流形 `.glb`)
- **开发构建**：Vite `8.4.4` + TypeScript `7.1.2`
- **音频引擎**：原生 Web Audio API 实时合成
