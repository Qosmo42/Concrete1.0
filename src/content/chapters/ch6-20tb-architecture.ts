import type { Chapter } from '@/types/domain';

export const ch620tbArchitecture: Chapter = {
  id: 'ch6-20tb-architecture',
  number: 6,
  title: '20TB時代のアーキテクチャ境界と階層化',
  subtitle: 'ワーキングセットの崖・Hot/Cold分離・数十億明細の冪等バッチ差し替え',
  readingMinutes: 16,
  tags: ['20TB設計', 'ワーキングセット', 'Hot/Cold階層化', 'Parquet', '冪等バッチ'],
  sections: [
    {
      id: 'working-set-cliff',
      heading: '1. メモリ比率の物理限界とワーキングセットの崖',
      blocks: [
        {
          type: 'paragraph',
          text: '第1〜5章では単一ノードのメモリやインデックスを中心に RDBMS の基本挙動を追ってきましたが、データ総量が 20TB（20,480GB）に達すると設計の前提が物理的に変わります。100GB であれば 128GB RAM のインスタンス 1 台で全テーブルと全インデックスがメモリに収まりますが、20TB に 512GB RAM の大型インスタンスを割り当てても、メモリ比率はわずか 2.5%（512 / 20,480）に過ぎません。',
        },
        {
          type: 'paragraph',
          text: 'さらに OS やコネクション領域を除いた実効ページキャッシュで見ると、MySQL 8.4 で `innodb_buffer_pool_size = 360G` に設定した場合は全体の 1.76%、PostgreSQL 17 で `shared_buffers = 128GB` と OS ページキャッシュ約 320GB を合算しても全体の約 2.19% です。残りの 97.5% 以上のページは常にストレージ上にしか存在しません。',
        },
        {
          type: 'paragraph',
          text: 'ここで問題になるのが「ワーキングセットの崖（Random I/O Cliff）」です。メモリ上のページ参照は約 100ns で完了しますが、クラウドのネットワークブロックストレージや分散ストレージへのランダム読み取りは 0.2ms〜1.5ms と、2,000倍から 15,000倍の時間を要します。日常のクエリが頻繁に触るページ群（アクティブワーキングセット）がキャッシュ容量を超えた瞬間、ヒット率がわずかに下がっただけで物理 IOPS（1秒あたりのディスクI/O回数）が跳ね上がります。',
        },
        {
          type: 'code',
          language: 'text',
          label: '論理 50,000 ページ読取/秒におけるキャッシュヒット率と必要物理 IOPS',
          code: `ヒット率 99.9% : 50,000 * 0.001 =    50 IOPS  (メモリ内で完結、応答 < 2ms)
ヒット率 99.0% : 50,000 * 0.010 =   500 IOPS  (通常運用の上限目安)
ヒット率 95.0% : 50,000 * 0.050 = 2,500 IOPS  (99.9%比で物理I/Oが 50倍 に急増)
ヒット率 80.0% : 50,000 * 0.200 = 10,000 IOPS (I/O待ちで接続プールが枯渇し連鎖遅延)`,
        },
        {
          type: 'paragraph',
          text: 'したがって 20TB のデータベースを安定稼働させる絶対条件は、「保存総量（Total Stored TB）」ではなく「アクティブワーキングセット」を `innodb_buffer_pool_size` または `shared_buffers` ＋ OS キャッシュの枠内（512GB 機なら 300GB〜400GB 以下）に閉じ込めることです。ワーキングセットは以下の合算で見積もります。',
        },
        {
          type: 'code',
          language: 'text',
          label: 'アクティブワーキングセットの算出式',
          code: `Active Working Set =
    (直近ホット期間のテーブルページ: 例 直近30日分の billing_headers / billing_items)
  + (検索対象パーティションにおける全 B-Tree インデックスの Root / Branch 非リーフページ)
  + (頻繁に更新・参照されるセカンダリインデックスのホットリーフページ)
  + (常時参照されるマスタ系テーブル全体: tenants, monthly_batches など)`,
        },
        {
          type: 'callout',
          tone: 'warn',
          title: '非パーティションの巨大グローバル B-Tree がキャッシュを破壊する理由',
          body: '5年分・100億行の `events` テーブルを分割せずに `idx_events_tenant (tenant_id)` を持つと、1テナントの過去1年分を数千行引くだけでも、3年前と昨日の行が別々の 8KB / 16KB ページに散在しているため数千回のランダムページ読取が発生します。1行 160B を読むために 16KB ページ全体をロードすると有効ペイロード率は 1% 未満となり、ホットな直近ページが次々とメモリから追い出されます。',
        },
      ],
    },
    {
      id: 'hot-cold-tiering',
      heading: '2. Hot / Cold 階層化と OLTP・OLAP 分離',
      blocks: [
        {
          type: 'paragraph',
          text: '20TB の内訳を棚卸しすると、大半の業務システムでは `events`（監査・行動イベント）や `billing_items`（請求明細）の複数年にわたる履歴データが 85%〜90% を占めています。直近の課金確定、ステータス更新、即時照会といった ACID トランザクションが必要な「Hot データ」は、多くの場合直近 90 日〜13 ヶ月分（1.2TB〜2.0TB）に収まります。',
        },
        {
          type: 'paragraph',
          text: 'この境界でストレージとエンジンを分離するのが Hot / Cold 階層化です。直近 13 ヶ月分の 2.0TB だけを RDBMS（PostgreSQL 17 / MySQL 8.4）の月次レンジパーティションとして保持し、14 ヶ月目以降の 18TB はオブジェクトストレージ（Amazon S3 / Google Cloud Storage）上の列指向フォーマット Apache Parquet へ退避します。',
        },
        {
          type: 'figure',
          figureId: 'hot-cold-tiering',
          caption: '図6-1: 20TBデータのHot/Cold階層化。直近2TBのみをRDBMSに残してワーキングセットをRAM内に維持し、過去18TBは月次パーティション切り離しでParquet約3TBへ圧縮退避する。',
        },
        {
          type: 'paragraph',
          text: 'RDBMS 上で 18TB を占めていた行指向テーブル＋複数のセカンダリ B-Tree インデックスは、B-Tree インデックスを捨てて RLE（ランレングス圧縮）や辞書エンコーディング、Zstandard 圧縮を組み合わせた Parquet へ変換すると、通常 2.5TB〜3.5TB（約 1/5〜1/7）まで縮小します。経年分析や監査検索は BigQuery、Amazon Athena、DuckDB、ClickHouse などの列指向 OLAP エンジンから直接実行します。',
        },
        {
          type: 'compareTable',
          title: '過去3年分（100億行）のテナント別売上集計を走らせた場合の挙動差',
          rows: [
            {
              aspect: '読み取りデータ量',
              postgres: '全25列を含むヒープページ全体を走査（数TBのシーケンシャル/ランダム読取）',
              mysql: '全25列を含むクラスタ化インデックスリーフ全体を走査（数TBの読取）',
            },
            {
              aspect: 'OLTP への副作用',
              postgres: 'リングバッファ制御はあるが I/O 帯域と OS キャッシュを大量消費し更新遅延を誘発',
              mysql: 'スキャン耐性LRUでも I/O スループット上限に張り付きコミット・レプリカ遅延を誘発',
            },
            {
              aspect: 'Cold 層（Parquet + OLAP）退避後',
              postgres: '`tenant_id` と `amount` の2列のみ抽出読取（約120GB走査）、RDBMS負荷は完全にゼロ',
              mysql: '`tenant_id` と `amount` の2列のみ抽出読取（約120GB走査）、RDBMS負荷は完全にゼロ',
            },
          ],
        },
        {
          type: 'callout',
          tone: 'tip',
          title: '欠損・二重計上を防ぐアーカイブパイプラインの鉄則',
          body: '月次退避バッチでは、`DELETE` ではなく対象月パーティションをまず `DETACH PARTITION CONCURRENTLY`（PostgreSQL）または `EXCHANGE PARTITION`（MySQL）で本体から切り離します。静止した切り離しテーブルから Parquet を出力し、「行数 `COUNT(*)` と金額合計 `SUM(amount)` が切り離し元と完全一致すること」を `monthly_batches` 管理テーブルに記録・検証した後にのみ `DROP TABLE` を実行します。',
        },
      ],
    },
    {
      id: 'parent-child-idempotent-batch',
      heading: '3. 1対多（親ヘッダ＋数十億明細）と冪等なバッチ差し替え',
      blocks: [
        {
          type: 'paragraph',
          text: 'エンタープライズ業務で頻出するのが、バッチ実行管理 `monthly_batches`、親テーブル `billing_headers`（月数十万〜数百万件）、子テーブル `billing_items`（月3億件 × 36ヶ月 ＝ 約108億件）という 1対多の階層構造です。20TB 規模では、この親子構造の正規化境界とバッチ再実行（冪等性）の設計を誤ると夜間バッチが翌朝までに終わらなくなります。',
        },
        {
          type: 'paragraph',
          text: '第一のアンチパターンは、`JOIN` を嫌って親 `billing_headers` の属性（請求先住所、契約プラン名、通貨コード、税率設定、承認ステータスなど計 180B）を子 `billing_items` の全行へ非正規化コピーする設計です。100億行で 180B が重複すると、それだけで 1.8TB のディスクとキャッシュを浪費します。',
        },
        {
          type: 'paragraph',
          text: 'さらに親の承認ステータスが `draft` から `confirmed` に変わるたびに 3億行の明細を `UPDATE` する羽目になります。子明細には検索とパーティションプルーニングに必要な最小キー（`tenant_id`、`billing_month`、`header_id`）だけを持たせます。',
        },
        {
          type: 'paragraph',
          text: '第二のアンチパターンは、月次再計算バッチを 3億回の `INSERT ... ON CONFLICT DO UPDATE`（PostgreSQL）や `INSERT ... ON DUPLICATE KEY UPDATE`（MySQL）で上書きする設計です。既存 100億行の B-Tree に対する 3億回のランダム探索とページ更新が走り、大量のデッドタプルや Undo ログ、WAL/Binlog を発生させて数時間を費やします。',
        },
        {
          type: 'paragraph',
          text: '大規模バッチで最も高速かつ冪等な手法は、「インデックスなしのステージングテーブルへ一括ロード → インデックス一括構築＋検算 → パーティション単位のアトミック差し替え → 事前集計サマリ更新」の4段階パイプラインです。途中で障害が起きてもステージングテーブルを破棄して最初からやり直すだけで同じ最終状態に収束します。',
        },
        {
          type: 'code',
          language: 'sql',
          label: 'PostgreSQL 17: 3億明細のステージング投入と無停止パーティション差し替え',
          code: `-- 1. 本番と同じ列構造の空ステージングテーブルを作成 (インデックスはまだ貼らない)
DROP TABLE IF EXISTS billing_items_stage_202604;
CREATE TABLE billing_items_stage_202604 (LIKE billing_items INCLUDING DEFAULTS INCLUDING CONSTRAINTS);

-- 2. COPY でシーケンシャルに最速ロード後、並列 B-Tree 構築と CHECK 制約付与
--    (ATTACH 時の全行排他スキャンを回避するため事前に範囲 CHECK 制約を検証済にしておく)
-- COPY billing_items_stage_202604 FROM PROGRAM '...' WITH (FORMAT binary);
CREATE INDEX idx_stage_202604_tenant_hdr ON billing_items_stage_202604 (tenant_id, header_id);
ALTER TABLE billing_items_stage_202604
  ADD CONSTRAINT chk_month_202604
  CHECK (billing_month >= DATE '2026-04-01' AND billing_month < DATE '2026-05-01');
ANALYZE billing_items_stage_202604;

-- 3. 旧月次パーティションを CONCURRENTLY に切り離し、新テーブルを接続して管理台帳を更新
ALTER TABLE billing_items DETACH PARTITION billing_items_202604_v1 CONCURRENTLY;

BEGIN;
SET LOCAL lock_timeout = '2s';
ALTER TABLE billing_items ATTACH PARTITION billing_items_stage_202604
  FOR VALUES FROM ('2026-04-01') TO ('2026-05-01');
UPDATE monthly_batches
   SET status = 'published', active_table = 'billing_items_stage_202604', updated_at = now()
 WHERE billing_month = DATE '2026-04-01';
COMMIT;

-- 4. 切り離し済みの旧版をバックグラウンドで即座にファイル削除 (デッドタプル ゼロ)
DROP TABLE billing_items_202604_v1;`,
        },
        {
          type: 'code',
          language: 'sql',
          label: 'MySQL 8.4: PK順ロードと EXCHANGE PARTITION による瞬時スワップ',
          code: `-- 1. PK (billing_month, tenant_id, item_id) 順にソート済みのCSV/バイナリを高速ロード
--    LOAD DATA INFILE '/tmp/items_202604.tsv' INTO TABLE billing_items_stage_202604;
ANALYZE TABLE billing_items_stage_202604;

-- 2. 範囲検証済みのステージングテーブルと対象月パーティションをメタデータ操作のみで入れ替え
SET SESSION lock_wait_timeout = 2;
ALTER TABLE billing_items
  EXCHANGE PARTITION p_202604
  WITH TABLE billing_items_stage_202604
  WITHOUT VALIDATION;

-- 3. 入れ替え後にステージング側へ移った旧データを TRUNCATE / DROP で一瞬で解放
DROP TABLE billing_items_stage_202604;`,
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'ダッシュボード表示には事前集計テーブルを併用する',
          body: 'テナント管理画面を開くたびに数百万件の `billing_items` を `SUM(amount)` するとキャッシュを圧迫します。上記ステップ3の差し替えと同時に、`billing_headers` または月次サマリテーブル（`tenant_id, billing_month, category_code, item_count, total_amount`）を確定値で一括更新しておけば、オンライン画面の読み取りは常に数行の主キー参照だけで完結します。',
        },
      ],
    },
  ],
};
