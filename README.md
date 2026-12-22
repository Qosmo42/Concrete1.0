<div align="center">

<img src="public/favicon.svg" width="96" alt="" />

# keisha

飲み会の割り勘で、傾斜配分をさくっと計算

**[app.hidezosuganuma.net/keisha](https://app.hidezosuganuma.net/keisha)**

![React](https://img.shields.io/badge/React-1d1a12?style=flat-square&logo=react&logoColor=ffd84d)
![TypeScript](https://img.shields.io/badge/TypeScript-1d1a12?style=flat-square&logo=typescript&logoColor=ffd84d)
![Vite](https://img.shields.io/badge/Vite-1d1a12?style=flat-square&logo=vite&logoColor=ffd84d)

<br />

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshot-dark.png" />
  <img src="docs/screenshot-light.png" width="800" alt="傾斜を平等から管理職のみまで変えたときの画面" />
</picture>

</div>

<br />

合計金額とグループごとの人数を入れて、スライダーで傾斜を決めると、1人あたりの支払額が出ます。結果はコピーしてチャットなどに貼り付けられます。

## 開発

```sh
pnpm install
pnpm dev      # 開発サーバー（http://localhost:5173/keisha/）
pnpm test     # 計算ロジックのテスト（Node.js 22.18以上）
pnpm build    # dist/ に出力
```

## ライセンス

[MIT](LICENSE) © 2026 Hidezo Suganuma

<sub>数字の表示には [M PLUS Rounded 1c](https://fonts.google.com/specimen/M+PLUS+Rounded+1c) のサブセットを使用しています（Copyright 2016 The Rounded M+ Project Authors、[SIL Open Font License 1.1](https://openfontlicense.org/)）。</sub>
