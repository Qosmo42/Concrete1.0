# Changelog

[简体中文](CHANGELOG.md) | [English](CHANGELOG_EN.md) | 日本語 | [한국어](CHANGELOG_KO.md) · [README へ戻る](README_JA.md)

本ページでは Tressform 各バージョンの更新概要をまとめています。各バージョンのリンクから詳細な更新内容や比較アーカイブをご覧いただけます。

---

## [V0.4](changelog/v0.4_JA.md)（2026-12-28）

- **3 段階の多角度ビジュアルレビューと自律リワーク（[visual-review.md](references/visual-review.md)）**：基礎造形・レイヤー統合後・最終稿の 3 タイミングでビジュアルレビューを導入。技術チェック通過後も視覚的な問題に応じて修正・再分割・部分再構築を選び、全レイヤー復帰後の同アングル再撮影で検証します。
- **アート検収の強化（[artistic-review.md](references/artistic-review.md)）**：最終稿はまずラベル無しの全レイヤークレイを単独で読み取ってからリファレンスと照合。造形の改善余地チェックと、複製上での試行による「視覚的な純増」基準を追加しました。
- **自動遮蔽解析・同アングル分解ツール（`render_views.py --review` · [visual_review.py](scripts/visual_review.py)）**：読み取り専用スナップショット上で全レイヤークレイ、パーツ色分け、遮蔽毛束の自動特定（`--watch` / `--candidates`）、グループ一時非表示（`--lift`）を行い、ローカル `review.html` とサンプリング記録を生成します。
- **大きな設計変更のビジュアル選択＆多視点 3 案比較ページ（[choice.md](references/choice.md) · [compare_options.py](scripts/compare_options.py)）**：通常修正と重大変更を明確に分離し、比較ページを 2〜3 案・多視点・視点別ズーム対応へ拡張。複雑なキャラクターヘアの処理品質もさらに向上しました。

👉 詳細ノート：[changelog/v0.4_JA.md](changelog/v0.4_JA.md) ｜ V0.4 比較作例：[README_JA.md](README_JA.md#作例ショーケース)

---

## [V0.3](changelog/v0.3_JA.md)（2026-12-24）

- **全主要エリアへの基礎毛流れ設計の拡張（[flow.md](references/flow.md)）**：基礎毛流れの設計をすべての主要エリアへ広げ、側面・頭頂部・背面など正面以外のアングルの構造整合性とクリーンさを大幅に向上。
- **毛束造形図解と 8 組の比較図鑑（[strand-design.md](references/strand-design.md) · [strand-guide.html](assets/strand-guide.html)）**：やや軽量なモデルにとって「良い毛束が作れないのではなく、そもそも良い毛束がどう見えるか分からない」という課題に対し、8 組のクレイ・コントロールメッシュ比較図とオフライン図鑑を追加。
- **単一毛束・部分造形実験とハイブリッド手法対応**：前髪 1 枚や毛先だけの試作を行える独立入口を追加し、直接配置・プロシージャル生成・サーフェスツール・手動調整の併用を明文化。短縮コマンド `/tref` も追加。
- **DeepSeek 実機検証での大幅改善**：DeepSeek V4.1 Flash-1214（思考レベル Max）において、構造の破綻を抑えて再現度を大きく引き上げつつ、単回実測の所要時間を 44 分 47 秒から 20 分 34 秒へ短縮。

👉 詳細ノートと V0.2 vs V0.3 比較図（DeepSeek 実測含む）：[changelog/v0.3_JA.md](changelog/v0.3_JA.md)

---

## [V0.2](changelog/v0.2_JA.md)（2026-12-21）

- **制作前のリファレンス視覚分析と動的毛束分け（[visual-analysis.md](references/visual-analysis.md)）**：独立した「読図・領域分け」入口を追加し、3 スケール観察・T 字遮蔽判別と「造形を保ちつつ案を改める」原則を確立。
- **「トポロジー上の分岐」と「見た目上の隙間」の分離制御**：稜線の分化・分岐列・視認隙間位置を分離し、輪郭や余白に関わる細い毛束の個別メッシュ化に対応。
- **曖昧箇所の「画像比較選択」とオフライン比較ツール（[choice.md](references/choice.md) · [compare_options.py](scripts/compare_options.py)）**：破線ルート・同アングルクレイ比較と外部依存ゼロの HTML 比較ビューアを追加。
- **モデル横断の安定性向上**：GPT-6.3 Astra、Gemini-4 Neon、Gemini Helium（Extra High）のすべてで大幅な品質向上を達成。

👉 詳細ノートと V0.1 vs V0.2 モデル別比較図：[changelog/v0.2_JA.md](changelog/v0.2_JA.md)

---

## [V0.1](changelog/v0.1_JA.md)（2026-12-19）

- Tressform Blender Agent Skill 初回リリース。**A–G** の連続薄面スタイライズド髪モデリング・診断フローを確立。
- 外部パッケージ不要の読み取り専用バックグラウンド検査スクリプトを同梱し、デュアルライセンス構成（Skill マテリアルはルート `LICENSE`、Python スクリプトは `GPL-3.0-or-later`）を採用。

👉 詳細ノート：[changelog/v0.1_JA.md](changelog/v0.1_JA.md)
