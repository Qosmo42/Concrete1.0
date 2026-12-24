<div align="center">

<img src="../../icons/icon128.png" width="96" alt="Click Recorder">

# Click Recorder: Auto Clicker

ブラウザでの操作を記録して再生します。クリック、入力、メニュー、ポップアップ、ページ移動を、あなたのタイミングのまま。無料・オープンソース・プライバシー重視。

[English](../../README.md) · [العربية](README.ar.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Português](README.pt-BR.md) · [Русский](README.ru.md) · **日本語** · [한국어](README.ko.md) · [हिन्दी](README.hi.md) · [বাংলা](README.bn.md) · [Bahasa Indonesia](README.id.md) · [Türkçe](README.tr.md) · [Italiano](README.it.md) · [Tiếng Việt](README.vi.md) · [Polski](README.pl.md) · [Українська](README.uk.md) · [Nederlands](README.nl.md) · [فارسی](README.fa.md) · [اردو](README.ur.md) · [ไทย](README.th.md) · [Kiswahili](README.sw.md)

</div>

<div dir="ltr">

> これは翻訳版です。詳しくは[英語の README](../../README.md) をご覧ください。

<img src="../hero.png" alt="Click Recorder" width="100%">

## 機能

- クリック、ダブルクリック、右クリック、入力、ドロップダウン、ページ移動を実際のタイミングで記録します。
- メニューやダイアログが表示されるのを待ち、ページが変わってもボタンを文字で見つけます。
- 再読み込みや別サイトへの移動の後も、記録と再生を続けます。
- ページ上に停止ボタン付きのバーを表示。ショートカット `Alt+Shift+R` と `Alt+Shift+P` も使えます。
- 繰り返し（回数指定・無限）、速度、固定間隔、ランダムな「人間らしい」間隔、カウントダウン、時間制限。
- ステップ編集、名前付きプロファイル、.json ファイルでのエクスポート / インポート。
- **Beta** · どんな AI でも記録を書けます。MCP サーバーを使えば AI アプリが直接ファイルを作成します。
- プライバシー: アカウント不要、トラッキングなし、通信なし、パスワードは記録しません。
- サイドパネルで開けて、バックグラウンドのタブや最小化したウィンドウでも再生を続けます。

## インストール

1. [最新リリース](https://github.com/nourddinak/auto-clicker-extension/releases/latest)から .zip をダウンロードして展開します。
2. `chrome://extensions` を開き、「デベロッパー モード」をオンにします。
3. 「パッケージ化されていない拡張機能を読み込む」をクリックしてフォルダを選びます。
4. 使いたいタブを再読み込みします。

## 使い方

1. **● Record**（または `Alt+Shift+R`）を押して、操作を行います。
2. ページ下部のバーにある **■ Stop recording** をクリックします。
3. **▶ Play**（または `Alt+Shift+P`）を押します。**■ Stop** か Esc でいつでも止められます。
4. **Profiles** に保存しておけば後で使えます。

## AI に記録を書いてもらう (beta)

ポップアップ → **AI** → **Copy AI instructions** をコピーして任意の AI に貼り付け、やりたいことを伝えます。返答を .json ファイルとして保存し、**Profiles** からインポートします。開発者は MCP サーバーも使えます: [英語の README](../../README.md#-let-an-ai-write-a-recording-beta) を参照。

## プライバシー

必要な権限は `storage` だけです。データがブラウザの外に出ることはありません。

## ライセンス

MIT © 2026 [nourddinak](https://github.com/nourddinak)

</div>
