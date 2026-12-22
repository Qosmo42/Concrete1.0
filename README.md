# 成都 · 城市观察（CHENGDU OBSERVATORY）

以绕城环城绿道与天府南北中轴为卷，观察「两山夹一城、雪山下的公园城市」三维建筑空间。

策展与制作：**杜圣宜**。原站已下线，本仓库保存前端源码、数据处理脚本以及可直接用于本地预览的三维地图数据。

## 本地预览

```bash
npm ci
npm run build
npm run preview
```

打开终端提示的本地地址（默认 `http://localhost:4173/`）即可完整交互浏览。

## 静态部署（Cloudflare Pages / Vercel / 任意静态托管）

```bash
npm run build
```

`dist/` 是可独立托管的静态产物。日常备份以源码和 `public/data/` 为准，构建时会自动将数据复制到 `dist/data/`。

## 数据重烘焙（可选）

本地预览可直接使用现成的数据。重新生成数据需要另外准备 `scripts/raw_cache/` 下的原始输入以及 Python 地理数据依赖，脚本不会自动下载这些文件。

```bash
python scripts/build_chengdu_data.py
```

数据许可、署名及处理方法见 [public/DATA_SOURCES.md](./public/DATA_SOURCES.md)。
