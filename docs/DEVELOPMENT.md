# 开发说明

## 从一份干净的仓库开始

Python 3.11+ 负责还原和构建，Node.js 22+ 负责运行局域网服务和测试。两个终端工具的依赖都已随仓库提供。构建期间无需访问网络。

```sh
python build.py --lan --models
python test.py --lan --extended
```

`--out` 可以指定其他输出目录，构建和测试须使用相同路径。构建使用输出目录下的独立临时目录，从源码重新生成内嵌页面，不会改动仓库内的原版模型。再次构建会更新同名产物。若要彻底清除旧的自定义场地，请改用新的输出目录。

| 入口 | 结果 |
| --- | --- |
| `python build.py` | 生成可独立运行的 `dist/index.html` |
| `python build.py --lan` | 在 HTML 之外生成 `dist/lan/server.cjs` 和局域网资源 |
| `python build.py --models-only` | 只导出三个校园模型和五个有骨骼动画的角色 |
| `python test.py` | 验证运动、棋牌和电脑练习的核心规则 |
| `python test.py --lan` | 在已有构建上运行双客户端、断线恢复和房间状态检查 |
| `python test.py --extended` | 增加完整赛程模拟，包括全场篮球、网球、乒乓球和排球 |

网络测试仅绑定 127.0.0.1 的临时端口，每组测试结束后自动关闭测试进程。正式开房使用 `node dist/lan/server.cjs`，如需自选端口可加 `--port=8190`。局域网房间使用 HTTP 和 WebSocket，由房主电脑管理状态。不要对公网开放。

## 从哪里开始改

| 文件 | 作用 |
| --- | --- |
| `game/tour.html` 和 `game/tour.js` | 漫游界面、场景载入、相机与输入 |
| `game/party.js`、`formation.js`、`flight.js` | 角色控制、同伴编队与飞行 |
| `game/contact.js`、`footing.js`、`inside.js`、`atlas.js` | 地面与碰撞、室内切换、楼层图 |
| `game/clubmap.js` 和 `game/lan/grounds.js` | 场地入口、教室与场地编号 |
| `game/lan/rules.js` | 玩法说明、斗地主、象棋、五子棋 |
| `game/lan/sports.js`、`full.cjs`、`netgames.cjs` | 羽毛球与半场篮球、全场篮球和其余三项球类的规则与模拟 |
| `game/lan/room.cjs`、`server.cjs` | 双人房间、席位、暂停与重连 |
| `game/lan/practice.cjs`、`portable.cjs`、`direct.cjs` | 电脑练习与浏览器之间的 WebRTC 直连 |
| `game/engine.py`、`lan_pack.py`、`portable_bundle.py`、`pack.py` | 组合渲染引擎、场馆提取、脚本和页面打包 |

## 资源格式

`assets/manifest.json` 记录解压后每个文件的原始长度和 SHA-256。资源存储为标准 gzip，解压后是原版文件，直接克隆即可获取完整数据。

- `Yuzhong_Game.glb` 是校园主模型。局域网版会从场景树中选出各个场馆和教室。编辑后请保留 `game/lan_pack.py` 中引用的节点名，或同步更新提取规则。
- `Yuzhong_Horizon.glb` 是远景。 `Yuzhong_Collision.glb` 供其他引擎导入和查看。网页使用独立的 `nav.json`、`chart.json` 和 `airspace.bin` 处理碰撞、地图和飞行。
- `game/actors/` 保存五个 GLB 与对应的 WebP 头像。角色朝向 +Z，Y 轴向上。替换角色时检查 Idle、Walk、Run、Wave、Hover、Fly 六个动画片段及脚底高度。
- 更换场景时需同步处理导航和空域数据。只有外观模型的改动不会自动改变可通行区域。

## 排查

- 载入失败时，请确认打开的是构建后的 `dist/index.html`，并开启浏览器硬件加速。手机浏览器内存不足时，可先在电脑开房，通过局域网大厅加载单个场地。
- 连接失败时，先确认两台设备在同一网络且允许互访。房主使用本机地址，朋友使用房主显示的局域网地址。若浏览器不支持 WebRTC，可选局域网模式。
- 本项目提供可编辑游戏源码和已构建的 glTF 资产。原始照片、第三方视频与内部研究目录不在仓库中。
