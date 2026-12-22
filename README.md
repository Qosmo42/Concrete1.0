# Modern Airliners

适用于 Minecraft `1.21.1`（Fabric）的 **Immersive Aircraft** 现代民航客机拓展模组。新增 5 架纯民用高精度曲面喷气客机与公务机，配备 `1024×1024` 经典全彩旗舰涂装、半透明 3D 驾驶舱与发光航电仪表、拟真渐进加速飞行物理、定制喷气音效与完整可动部件。

![Modern Airliners Fleet 3-View](docs/images/airliners_preview.png)

## 前置依赖

### 必须前置
- **Minecraft**：`1.21.1`
- **Fabric Loader**：`>= 0.16.0`
- **Java**：`21+`
- **Fabric API**：适配 `1.21.1`
- **Immersive Aircraft**：`>= 1.7.0+1.21.1`

### 推荐搭配（可选）
- **Horizon Cruise**（高速巡航区块优化模组）：在 `400–830 km/h` 高速巡航时保持流畅视距与区块加载。

## 收录机型

| 机型 | 尺寸 (长 × 翼展 × 高) | 面数 | 特色 |
|---|---|---:|---|
| **Gulfstream G650** | `14.0m × 14.0m × 3.9m` | `4,470` | 藏蓝香槟金商务涂装、单侧 8 扇椭圆舷窗、T 型尾翼、尾吊双发 BR725 |
| **COMAC C919** | `17.5m × 16.1m × 5.3m` | `3,706` | 商飞蓝绿双飘带首飞涂装、4 块流线大视野风挡、LEAP-1C 短舱与融合小翼 |
| **Airbus A350-900** | `26.0m × 25.1m × 6.7m` | `5,003` | 标志性黑色“墨镜”风挡面罩、空客碳纤蓝尾翼、弯刀融合鲨鱼鳍小翼、Trent XWB 引擎 |
| **Boeing 747-8** | `30.0m × 26.9m × 7.8m` | `5,789` | 双层鹅头流线机身、波音日出红橙金蓝涂装、4 台 3D 锯齿状 Chevron 短舱、斜切翼尖与 18 轮重型起落架 |
| **Concorde 协和** | `25.0m × 10.5m × 5.0m` | `4,756` | 可动下垂机头与护目镜、S 型双三角翼、翼下四发矩形进气道、发光加力燃烧室与蓝白红三色垂尾 |

## 构建与测试

```bash
# 重新生成模型、贴图与数据资产并校验
python3 tools/generate_assets.py && python3 tools/validate_assets.py

# 编译与运行单元测试（需 JDK 21）
./gradlew test build --no-daemon -PmcModsDir=/path/to/mods
```
