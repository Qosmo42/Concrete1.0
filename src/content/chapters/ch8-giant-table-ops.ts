import type { Chapter } from '@/types/domain';

export const ch8GiantTableOps: Chapter = {
  id: 'ch8-giant-table-ops',
  number: 8,
  title: 'マルチTBテーブルの無停止運用と地雷回避',
  subtitle: '巨大DELETEの禁忌・autovacuum餓死とXID周回・無停止DDLとPITR',
  readingMinutes: 18,
  tags: ['DROP PARTITION', 'autovacuum', 'XID周回', 'gh-ost', 'CONCURRENTLY', 'PITR'],
  sections: [
    {
      id: 'partition-lifecycle-vs-delete',
      heading: '1. 億単位のDELETEが禁忌な理由とパーティション切り離し',
      blocks: [
        {
          type: 'paragraph',
          text: '20TB 規模の本番データベースで絶対に実行してはいけない SQL が、期限切れデータを一括削除する `DELETE FROM events WHERE created_at < \'2025-01-01\'`（対象3億行）です。行単位の `DELETE` はファイル削除ではなく「3億件のトランザクション更新」として処理されるため、システム全体を巻き込む連鎖障害を引き起こします。',
        },
        {
          type: 'paragraph',
          text: 'MySQL 8.4（InnoDB）では、削除対象 3億行の旧イメージがすべて Undo テーブルスペースへ書き出されて History List Length が数千万に跳ね上がり、他トランザクションの MVCC 読み取りまで一斉に劣化します。さらに数十GBの Redo ログと `ROW` 形式の Binlog が生成され、レプリカが 3億行の削除再生に追われて数時間のレプリケーション遅延が発生します。しかも削除完了後も `.ibd` ファイルのサイズは 1B も縮まず、ページ内に断片化した空き領域が残るだけです。',
        },
        {
          type: 'paragraph',
          text: 'PostgreSQL 17 でも同様に、3億個のヒープタプルに `xmax` を書き込むために 60GB 超の WAL が噴出し、ヒープと全インデックスに 3億個のデッドタプルが残ります。ディスク容量は全く回復しないどころか、直後に走る巨大 `VACUUM` が数日間にわたりストレージ I/O 帯域を食い潰します。',
        },
        {
          type: 'figure',
          figureId: 'partition-drop-vs-delete',
          caption: '図8-1: 3億行の一括DELETEによるUndo/デッドタプル爆発・レプリカ遅延と、パーティション切り離し（DETACH / DROP PARTITION）による無停止ファイル解放の対比。',
        },
        {
          type: 'paragraph',
          text: '時系列の保持期間があるテーブルは最初から月次または週次のレンジパーティションとして設計し、データ破棄はファイルシステム上の `unlink`（ファイル削除）に帰着させます。PostgreSQL 17 では親テーブルへの `ACCESS EXCLUSIVE` ロックを避けるため、必ず `DETACH PARTITION ... CONCURRENTLY` で切り離してから個別テーブルを `DROP` する2段階手順を踏みます。',
        },
        {
          type: 'code',
          language: 'sql',
          label: '無停止での月次データ破棄手順（PostgreSQL 17 / MySQL 8.4）',
          code: `-- PostgreSQL 17: SHARE UPDATE EXCLUSIVE ロックのみで無停止切り離し → 即時ファイル削除
SET lock_timeout = '2s';
ALTER TABLE events DETACH PARTITION events_202412 CONCURRENTLY;
DROP TABLE events_202412;

-- MySQL 8.4: パーティション単位の .ibd ファイルをメタデータ更新のみで即座に解放
SET SESSION lock_wait_timeout = 2;
ALTER TABLE events DROP PARTITION p_202412;`,
        },
        {
          type: 'scenarioLink',
          scenarioId: 'delete-vs-partition-drop',
          title: '実測シナリオで確認：大量 DELETE とパーティション DROP のコスト差',
          description: '行単位の `DELETE` が発生させるバッファ更新・WAL/Undoコストと、パーティション単位の切り離しがミリ秒単位で完了する挙動を比較します。',
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'パーティション未分割の既存マルチTBテーブルから安全に消す方法',
          body: 'どうしても非パーティションの巨大テーブルから古い行を削る場合は、主キーを 5,000件ずつ取得してマイクロバッチで `DELETE` し、ループごとにレプリカ遅延（MySQL の `Seconds_Behind_Source` / PostgreSQL の `pg_stat_replication.replay_lag` が 2秒未満か）と、InnoDB の `History List Length`（100,000 未満か）または PostgreSQL の `n_dead_tup` を監視して動的にスリープを挟みます。',
        },
      ],
    },
    {
      id: 'autovacuum-starvation-xid-wraparound',
      heading: '2. PostgreSQL最大の地雷: autovacuum餓死とXID周回',
      blocks: [
        {
          type: 'paragraph',
          text: 'PostgreSQL で数十億行のテーブルを運用するとき、既定パラメータのまま放置すると確実に踏む地雷が「autovacuum 餓死」と「トランザクションID（XID）周回停止」です。',
        },
        {
          type: 'paragraph',
          text: 'autovacuum が起動する閾値は `autovacuum_vacuum_threshold (既定 50) + autovacuum_vacuum_scale_factor (既定 0.2) × 総行数` で決まります。1万行のテーブルなら 2,050行の更新で起動しますが、50億行の `billing_items` テーブルでは 0.2 × 50億 ＝ 10億個のデッドタプルが溜まるまで autovacuum が一度も起動しません。',
        },
        {
          type: 'paragraph',
          text: '10億行分の肥大（約 150GB〜250GB）が溜まってからようやく起動しても、既定の I/O スロットリング（`autovacuum_vacuum_cost_limit = 200`、`autovacuum_vacuum_cost_delay = 2ms`）では毎秒数十MBしか処理できず、1周に何日もかかって更新速度に追いつけなくなります。',
        },
        {
          type: 'paragraph',
          text: 'さらに深刻なのが 32bit トランザクション ID（XID）の周回問題です。PostgreSQL は約42億の XID 空間を半分に分けて過去約21億トランザクションを可視判定するため、古いタプルの XID を定期的に凍結（`Freeze`）する必要があります。テーブル内の未凍結最古 XID を記録するメタデータ `relfrozenxid` の年齢（`age(relfrozenxid)`）が `autovacuum_freeze_max_age`（既定 2億）を超えると強制的な Anti-Wraparound VACUUM が走ります。',
        },
        {
          type: 'paragraph',
          text: 'しかし長時間の放置トランザクションや切断された論理レプリケーションスロット（`active = false`）が古い XID を掴み続けていると凍結が進みません。未凍結 XID 年齢が約21億4千万の上限（残り約4,000万 XID の安全境界 `xidStopLimit`）に達した瞬間、PostgreSQL はデータ破損を防ぐためクラスタ全体のあらゆる書き込みを強制拒否して停止します。',
        },
        {
          type: 'code',
          language: 'sql',
          label: 'PostgreSQL 17: 巨大テーブル専用の autovacuum 上書き設定と XID 監視クエリ',
          code: `-- 1. 割合 (0.2) を無効化し、固定件数 (50万行の更新 / 100万行の追記) で確実に小刻み起動させる
ALTER TABLE billing_items SET (
  autovacuum_vacuum_scale_factor = 0.0,
  autovacuum_vacuum_threshold = 500000,
  autovacuum_vacuum_insert_scale_factor = 0.0,
  autovacuum_vacuum_insert_threshold = 1000000,
  autovacuum_analyze_scale_factor = 0.0,
  autovacuum_analyze_threshold = 250000,
  autovacuum_vacuum_cost_limit = 2000,
  autovacuum_vacuum_cost_delay = 2
);

-- 2. XID 年齢 (relfrozenxid) とデッドタプル蓄積の上位テーブルを常時監視する (5億超で要警戒)
SELECT c.oid::regclass AS table_name,
       age(c.relfrozenxid) AS xid_age,
       pg_size_pretty(pg_total_relation_size(c.oid)) AS total_size,
       s.n_dead_tup,
       s.last_autovacuum
  FROM pg_class c
  JOIN pg_stat_user_tables s ON s.relid = c.oid
 WHERE c.relkind IN ('r', 'm') -- 個別パーティションは 'r' (親 'p' は実ストレージを持たない)
 ORDER BY age(c.relfrozenxid) DESC
 LIMIT 10;`,
        },
        {
          type: 'callout',
          tone: 'pg',
          title: '月次パーティション化が VACUUM と XID 凍結を根本解決する理由',
          body: '単一 5TB のテーブルに対する VACUUM は巨大インデックス全体の再走査を伴いますが、月次レンジパーティション（1個約 140GB × 36ヶ月）に分割しておけば、日々の VACUUM と凍結は書き込みが発生している「当月パーティション 140GB」だけに限定されます。更新が終わった過去月パーティションは一度 `VACUUM (FREEZE, ANALYZE)` が完了すれば全ページの Visibility Map が `all-frozen` となり、以降の XID 凍結スキャンコストがほぼゼロになります。',
        },
      ],
    },
    {
      id: 'zero-downtime-ddl-and-pitr',
      heading: '3. マルチTBの無停止DDLと物理バックアップ・PITR',
      blocks: [
        {
          type: 'paragraph',
          text: '数GBのテーブルでは数秒で終わるスキーマ変更（DDL）やバックアップも、数TBのテーブルでは本番障害の引き金になります。「オンライン DDL 対応」と書かれた構文であっても、内部でテーブル再構築（Table Rebuild）が走るかどうかを必ず見極めます。',
        },
        {
          type: 'paragraph',
          text: 'MySQL 8.4 では末尾への列追加などの多くが `ALGORITHM=INSTANT`（メタデータ変更のみ、数ミリ秒）で完了します。しかし、列のデータ型変更、主キー変更、文字コード変更などは `ALGORITHM=INPLACE` であっても内部でテーブル全体のコピー再構築を行います。4TB の `billing_items` で `INPLACE` 再構築を走らせると、追加で 4TB 以上の空きディスクを消費し、I/O 帯域を数時間圧迫した挙げ句、プライマリ完了後にレプリカ側でシングルスレッドの再構築が走って数時間のレプリケーション遅延を引き起こします。',
        },
        {
          type: 'paragraph',
          text: 'そのため MySQL でマルチTBテーブルの再構築を伴う変更を行う際は、gh-ost を標準採用します。gh-ost はトリガーを使わず、同構造のゴーストテーブル（`_billing_items_gho`）へ主キー順に小分けコピーを進めながら、`ROW` 形式の Binlog から変更差分を非同期適用します。レプリカ遅延が 1,500ms を超えたりプライマリの `Threads_running` が急増した瞬間に自動でコピーを一時停止（スロットリング）できるため、無停止かつ遅延ゼロで切り替えられます。',
        },
        {
          type: 'paragraph',
          text: 'PostgreSQL 17 では、インデックス追加には `CREATE INDEX CONCURRENTLY` を徹底し、外部キーや `CHECK` 制約の追加には `NOT VALID` で定義だけ即座に登録してから `VALIDATE CONSTRAINT` でロックの弱いバックグラウンド検証を行う2段階方式を使います。いずれの DDL でも先頭に `SET lock_timeout = \'2s\'` を置き、長時間クエリの後ろに DDL が並んで後続の通常クエリを堰き止めるメタデータロック雪崩を防ぎます。',
        },
        {
          type: 'code',
          language: 'sql',
          label: 'PostgreSQL 17: 数十億行の billing_items へ無停止で外部キー制約を追加する手順',
          code: `-- Step 1: 既存行の検証をスキップしてメタデータのみ登録 (一瞬で完了、新規書込から即時有効)
BEGIN;
SET LOCAL lock_timeout = '2s';
ALTER TABLE billing_items
  ADD CONSTRAINT fk_billing_items_header
  FOREIGN KEY (header_id) REFERENCES billing_headers (id)
  NOT VALID;
COMMIT;

-- Step 2: SHARE UPDATE EXCLUSIVE ロックで既存数十億行をオンライン検証 (SELECT / INSERT / UPDATE は無停止)
ALTER TABLE billing_items
  VALIDATE CONSTRAINT fk_billing_items_header;`,
        },
        {
          type: 'compareTable',
          title: '20TB 規模における無停止 DDL とバックアップ・PITR（時点復旧）の定石',
          rows: [
            {
              aspect: '再構築を伴う列型変更',
              postgres: '新列追加 → チャンク分割バックフィル更新 → `NOT VALID` 制約検証 → 列名切替で再構築回避',
              mysql: 'ネイティブ `INPLACE` はレプリカ遅延の危険大。gh-ost で Binlog 同期＋遅延スロットリング移行',
            },
            {
              aspect: '論理ダンプ (`pg_dump` / `mysqldump`)',
              postgres: '20TB ではリストアとインデックス再構築に 20〜40時間以上かかり RTO（目標復旧時間）が破綻（スキーマ定義保存用途に限定）',
              mysql: '同様に 20TB のリストアで RTO 破綻。長時間スナップショット保持による Undo 肥大も招く',
            },
            {
              aspect: '本番バックアップと PITR',
              postgres: 'クラウドボリュームの増分スナップショット（または pgBackRest 並列物理取得）＋ S3/GCS への継続 WAL アーカイブ',
              mysql: 'クラウドスナップショット（または Percona XtraBackup）＋ Binlog 継続退避による任意秒への PITR',
            },
            {
              aspect: 'リストア直後の注意点',
              postgres: 'EBS スナップショット復元直後は遅延ロードで初回読取が遅いため、重要領域は Fast Snapshot Restore を検討',
              mysql: '同様に EBS 遅延ロードに注意。Buffer Pool ウォームアップ完了まで段階的にトラフィックを戻す',
            },
          ],
        },
      ],
    },
  ],
};
