import type { Chapter } from '@/types/domain';

export const ch4PartitionBulk: Chapter = {
  id: 'ch4-partition-bulk',
  number: 4,
  title: 'パーティショニングとバルク処理',
  subtitle: 'パーティションプルーニング・高速データ投入・オンラインDDL',
  readingMinutes: 12,
  tags: ['パーティショニング', 'プルーニング', 'COPY', 'LOAD DATA', 'オンラインDDL'],
  sections: [
    {
      id: 'partition-pruning',
      heading: '1. レンジパーティションとプルーニングが効く条件',
      blocks: [
        {
          type: 'paragraph',
          text: '数億行を超えるログや注文履歴テーブルでは、インデックス自体がメモリ（バッファプール／共有バッファ）に収まらなくなり、古いデータの削除（`DELETE FROM logs WHERE created_at < ...`）も大量のI/Oとロック・デッドタプルを生みます。',
        },
        {
          type: 'paragraph',
          text: 'これを解決するのが宣言的パーティショニング（特に日付列によるレンジパーティション）です。論理的には1つのテーブルのまま、物理的には月別・日別の小さなテーブルとインデックスに分割します。古いデータの削除は `DELETE` ではなく、PostgreSQLでは `DETACH PARTITION CONCURRENTLY` → `DROP TABLE`、MySQLでは `DROP PARTITION` で無停止かつ肥大ゼロで完了します（手順の詳細は第8章）。',
        },
        {
          type: 'paragraph',
          text: '検索を速くする鍵は「パーティションプルーニング（Partition Pruning）」です。WHERE句にパーティションキーの条件が含まれると、オプティマイザは該当するパーティションだけをスキャン対象にし、残りのパーティションを完全にスキップします。',
        },
        {
          type: 'figure',
          figureId: 'partition-pruning',
          caption: '図4-1: パーティションキーを直接比較すると対象月のみ探索される（プルーニング）。関数加工や別列条件では全パーティション走査になる。',
        },
        {
          type: 'code',
          language: 'sql',
          label: 'プルーニングが効くクエリ vs 効かないクエリ',
          code: `-- プルーニングが効く: created_at の範囲から 2025-04 パーティションのみ選択
SELECT count(*) FROM events_part
WHERE created_at >= '2025-04-01' AND created_at < '2025-05-01';

-- プルーニングが効かない: パーティションキーを関数で加工している
SELECT count(*) FROM events_part
WHERE date_trunc('month', created_at) = '2025-04-01';`,
        },
        {
          type: 'scenarioLink',
          scenarioId: 'partition-pruning',
          title: '実測シナリオで確認：パーティションプルーニングの効果',
          description: '全パーティションスキャンと単一パーティションへの絞り込みで、読み取りページ数と実行時間がどう変わるかを確認します。',
        },
        {
          type: 'callout',
          tone: 'warn',
          title: 'パーティションを細かく切りすぎない',
          body: 'PostgreSQLでもMySQLでも、パーティション数が数千に達するとクエリのプランニング時間やファイルディスクリプタ・メモリ消費が急増します。まずは月次や週次など数十〜数百個の範囲に収めるのが安全です。また両エンジンとも、UNIQUE制約／PRIMARY KEYには必ずパーティションキーを含める制約があります。',
        },
      ],
    },
    {
      id: 'bulk-loading',
      heading: '2. 大量データ投入：1行INSERT vs バルクINSERT vs COPY / LOAD DATA',
      blocks: [
        {
          type: 'paragraph',
          text: '100万件のデータを1行ずつ `INSERT` して毎回コミットすると、100万回のネットワーク往復・SQLパース・WAL/Redoログのディスク同期（fsync）が走り、数十分かかります。大量データ投入では、処理のオーバーヘッドをまとめて削ることが重要です。',
        },
        {
          type: 'compareTable',
          title: '大量データ投入の手法比較',
          rows: [
            {
              aspect: '1行INSERT（オートコミット）',
              postgres: '最も遅い（毎回パース＋WAL flush）',
              mysql: '最も遅い（毎回パース＋Redo/Binlog fsync）',
            },
            {
              aspect: 'マルチ行INSERT（500〜2000行/文）',
              postgres: '1トランザクションにまとめると10〜50倍高速',
              mysql: '1トランザクションにまとめると10〜50倍高速',
            },
            {
              aspect: '専用バルクロード',
              postgres: 'COPY FROM（プロトコル直結で最速）',
              mysql: 'LOAD DATA INFILE（パース最小で最速）',
            },
            {
              aspect: 'セカンダリインデックスの扱い',
              postgres: '初期投入時はロード後に CREATE INDEX すると大幅に速い',
              mysql: 'PK順ソート済みデータ＋ロード後インデックス作成が最速',
            },
          ],
        },
        {
          type: 'scenarioLink',
          scenarioId: 'bulk-load-throughput',
          title: '実測シナリオで確認：バルク投入のスループット差',
          description: '1行ごとのINSERTとまとめて投入した場合の所要時間・トランザクションオーバーヘッドの差を確認します。',
        },
        {
          type: 'callout',
          tone: 'tip',
          title: '本番テーブルへの大量ロードはチャンク分割する',
          body: '運用中のテーブルへ1トランザクションで100万行を一気に書き込むと、レプリケーション遅延やUndo/WAL急増の原因になります。数千〜数万行ごとにチャンク分割してコミットし、必要に応じて短いスリープを挟むことでオンライン流量への影響を抑えられます。',
        },
      ],
    },
    {
      id: 'online-ddl-mdl',
      heading: '3. オンラインDDLとメタデータロックの落とし穴',
      blocks: [
        {
          type: 'paragraph',
          text: 'サービス無停止でカラム追加やインデックス作成を行うとき、見落とされがちなのが「メタデータロック（MDL: Metadata Lock / テーブル定義ロック）」による連鎖ブロックです。',
        },
        {
          type: 'paragraph',
          text: 'PostgreSQLの `CREATE INDEX CONCURRENTLY` や MySQLの `ALGORITHM=INPLACE` / `INSTANT` を使えば、実行中の大半の時間は通常の読み書きをブロックしません。しかし、DDLの開始時や終了時に一瞬だけ強いロック（PostgreSQLでは `ACCESS EXCLUSIVE` や `SHARE UPDATE EXCLUSIVE`、MySQLでは排他MDL）が必要になります。',
        },
        {
          type: 'paragraph',
          text: 'もしその瞬間に長時間実行中のSELECTが1本でもあると、DDLがそのSELECTの完了を待ち始めます。すると後続のすべての通常のSELECT/UPDATEが「DDLのロック待ちキューの後ろ」に並び、結果としてサービス全体がフリーズします。',
        },
        {
          type: 'code',
          language: 'sql',
          label: '本番DDLで必ず設定したいロックタイムアウト',
          code: `-- PostgreSQL: ロック待ちが2秒を超えたらDDL側を中断して後続クエリを守る
SET lock_timeout = '2s';
CREATE INDEX CONCURRENTLY idx_orders_status_created
  ON orders (status, created_at);

-- MySQL 8.4: ロック待ちタイムアウトを設定し、アルゴリズムを明示
SET SESSION lock_wait_timeout = 2;
ALTER TABLE orders
  ADD COLUMN note VARCHAR(255) NULL,
  ALGORITHM=INSTANT;`,
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'テーブル書き換えが起きるDDLを見分ける',
          body: 'PostgreSQL 11以降では定数DEFAULT付きの `ADD COLUMN` はテーブル書き換えなしで一瞬です。MySQL 8.0/8.4でも `ALGORITHM=INSTANT` で多くのカラム追加が即完了します。一方、データ型の縮小変更や `NOT NULL` の一括検証などは全行スキャン・書き換えを伴うため、事前にステージングで所要時間とロック種別を確認します。なお、MySQLの `ALGORITHM=INPLACE` であってもテーブル再構築を伴う変更ではマルチTB規模のテーブルで長時間のI/O負荷やレプリケーション遅延を引き起こすため、実務では `gh-ost` などのオンラインスキーマ変更ツールを使います（詳細は第8章）。',
        },
      ],
    },
  ],
};
