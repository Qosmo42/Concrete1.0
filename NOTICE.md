# 许可与素材来源

## 项目内容

《西北民族大学校园游戏》是一款以榆中校区为背景的独立游戏。学校名称与地名用于说明模拟场景。项目没有获得或暗示学校官方认证，许可证不授予学校商标、名称标识或第三方品牌的使用权。

本仓库中的原创游戏代码、构建脚本和文档适用根目录的 [MIT 许可证](LICENSE)。项目方随游戏提供校园模型、角色模型、动作、封面和实机截图，授权范围内的原创部分随项目一并按 MIT 条款发布。下面列出的第三方组件与数据保留各自的权利和条款。

## 地图与建筑

- 地物几何参考 [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)，其中来自 OpenStreetMap 的数据库内容按 [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/) 提供。参考范围可在 [OpenStreetMap](https://www.openstreetmap.org/way/232146075) 查看。再利用地图或派生数据库时，请按对应条款署名、标明来源并履行适用的共享义务。
- 场景布局和外观参考 [Esri World Imagery Wayback](https://livingatlas.arcgis.com/wayback/#mapCenter=104.154499%2C35.935333%2C17)（Esri / Vantor）、[学校公开宣传片](https://www.xbmu.edu.cn/images/22/bmd20260525.mp4)、[校基建处图书馆照片](https://www.xbmu.edu.cn/jjc/info/1261/1281.htm)、[民康体育场照片](https://www.xbmu.edu.cn/jjc/info/1261/1271.htm)、[《今日民大》](https://www.douyin.com/video/7617005362349231017) 等公开资料。
- 资料链接仅作出处说明，不授予原照片、影像、视频或网站内容的再分发权。游戏截图来自本项目的三维渲染。
- 模型以米为单位。楼背、层高、室内布局、房间功能与家具含推算和示意，不能用作现场通行、施工或测量依据。

## 随仓库提供的第三方代码

| 组件 | 用途 | 许可证 |
| --- | --- | --- |
| [Three.js r160](https://github.com/mrdoob/three.js/tree/r160) 与 glTF 加载器、相机控制器、反射组件 | 三维渲染 | [MIT](package/LICENSE) |
| [ws 8.23.4](https://github.com/websockets/ws) | 局域网双人房间 | [MIT](network/ws/LICENSE) |
| [qrcode-generator 1.4.4](https://github.com/kazuhikoarase/qrcode-generator) | 联机邀请二维码 | [MIT](network/qrcode-generator/LICENSE) |

重新分发游戏时，请保留项目及所用组件的版权声明、许可证和适用的地图署名。构建过程在输出目录放置项目的 LICENSE 与 NOTICE.md，局域网版同时保留其第三方组件许可。
