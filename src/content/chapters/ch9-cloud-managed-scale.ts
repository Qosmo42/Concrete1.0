import type { Chapter } from '@/types/domain';

export const ch9CloudManagedScale: Chapter = {
  id: 'ch9-cloud-managed-scale',
  number: 9,
  title: 'クラウドマネージドDBの内部構造とスケール限界',
  subtitle: 'ディスク直結型 vs 分散ログストレージ型・クラウドI/Oの急所・シャーディング境界',
  readingMinutes: 17,
  tags: ['RDS', 'Aurora', 'Cloud SQL', 'AlloyDB', 'IOPS', 'リードレプリカ', 'シャーディング'],
  sections: [
    {
      id: 'attached-block-vs-log-structured-cloud',
      heading: '1. ディスク直結型（RDS / Cloud SQL）と分散ストレージ型（Aurora / AlloyDB）',
      blocks: [
        {
          type: 'paragraph',
          text: 'クラウドマネージド RDBMS は、同じ MySQL 8.4 や PostgreSQL 17 互換であっても、下層のストレージアーキテクチャによって「ディスク直結（ブロックストレージ）型」と「ログ分散ストレージ型」の2系統に分かれます。20TB 規模ではこの内部構造の差が書き込みスループット、フェイルオーバー時間、検証環境のクローン速度を決定づけます。',
        },
        {
          type: 'paragraph',
          text: 'Amazon RDS（EBS 直結）や Google Cloud SQL は、コンピュートノードにネットワークブロックストレージ（EBS / Persistent Disk / Hyperdisk）を接続し、標準のオープンソースエンジンを動かします。クラッシュ時のページ破損（Torn Page: 16KB や 8KB の書き込み途中に 4KB 境界で断絶する現象）を防ぐため、InnoDB は全ダーティページを Doublewrite Buffer とデータファイルへ2回書き込みます。',
        },
        {
          type: 'paragraph',
          text: 'PostgreSQL も同様に、チェックポイント後の初回更新ページ全体を WAL に丸ごと記録する `full_page_writes = on` を必要とします。Multi-AZ 構成ではこれらのブロック変更をさらに別 AZ のスタンバイボリュームへ同期複製するため、バッチ更新時に大きな書き込み増幅が発生します。',
        },
        {
          type: 'paragraph',
          text: 'これに対し、Amazon Aurora や Google Cloud AlloyDB は「ログこそがデータベースである（The Log is the Database）」という設計を採ります。コンピュートノードは 16KB / 8KB のダーティデータページをストレージへ一切フラッシュせず、コンパクトな Redo / WAL の変更差分ログレコードだけを 3 AZ にまたがる分散ストレージ層（Aurora では 6ノード中過半数以上の4応答で書込確定とする合意方式のクォーラム 4/6）へ転送します。データページの組み立てはストレージノード側がバックグラウンドで非同期に行います。',
        },
        {
          type: 'figure',
          figureId: 'cloud-storage-arch',
          caption: '図9-1: ディスク直結型（RDS / Cloud SQL）のページ＋二重書込パスと、分散ログストレージ型（Aurora / AlloyDB）のWAL差分転送＋共有ストレージ構造の比較。',
        },
        {
          type: 'compareTable',
          title: '20TB 運用におけるディスク直結型と分散ログストレージ型の構造比較',
          rows: [
            {
              aspect: 'プライマリの書込通信量',
              postgres: 'RDS/Cloud SQL: WAL ＋ `full_page_writes` ＋ チェックポイント 8KB フラッシュで増幅大',
              mysql: 'RDS/Cloud SQL: Redo ＋ Binlog ＋ Doublewrite (16KB×2) で増幅大',
            },
            {
              aspect: 'Aurora / AlloyDB での書込',
              postgres: 'WAL 差分のみ転送。`full_page_writes` とチェックポイント I/O スパイクが完全に消滅',
              mysql: 'Redo 差分のみ転送。Doublewrite Buffer とチェックポイントフラッシュが完全に消滅',
            },
            {
              aspect: 'リードレプリカの仕組み',
              postgres: '直結型は各レプリカが独自20TBディスクへWAL再生。分散型は同一ストレージを共有し遅延 10〜30ms',
              mysql: '直結型は独自20TBディスクへBinlog再実行。分散型は同一ストレージ共有で増設も数分で完了',
            },
            {
              aspect: '20TB 本番データの検証複製',
              postgres: '直結型はスナップショットからのボリューム復元が必要。分散型は Copy-on-Write（変更されたブロックだけ新規複製する方式）クローンで数分・追加容量最小',
              mysql: '同様に分散型（Aurora Fast Clone）なら 20TB のバッチ検証環境をデータコピーなしで即座に作成可能',
            },
          ],
        },
      ],
    },
    {
      id: 'cloud-io-bottlenecks-cost-tuning',
      heading: '2. クラウド特有のI/Oボトルネックとコスト・設定の急所',
      blocks: [
        {
          type: 'paragraph',
          text: 'クラウド環境で 20TB を扱う際、CPU 使用率は 20% と余裕があるのにクエリが一斉に詰まる障害が頻発します。原因の大半は、クラウドストレージ特有の「MB/s スループット上限」または「キャッシュミス時のネットワーク読み取りレイテンシ」への到達です。',
        },
        {
          type: 'paragraph',
          text: 'たとえば AWS EBS の汎用 gp3 ボリュームは最大 16,000 IOPS・最大スループット 1,000 MB/s が上限です。1,000 MB/s のパイプでは、2TB のパーティションをフルスキャンしたりインデックスを再構築するだけで最短でも約 35分（2,097,152 MB / 1,000 MB/s）帯域を占有します。',
        },
        {
          type: 'paragraph',
          text: '同じタイミングで autovacuum やチェックポイント書き込みが重なると、IOPS に余裕があっても MB/s 上限に張り付いてディスクキュー待ちが数十ミリ秒へ跳ね上がります。またインスタンスサイズ自体にも「EBS 最適化帯域幅」の上限があるため、ストレージ側だけ io2 Block Express 等で IOPS を引き上げても小型インスタンスでは頭打ちになります。',
        },
        {
          type: 'paragraph',
          text: '一方、分散ストレージ型（Aurora 等）は書き込み帯域に強い反面、メモリ（Buffer Pool / `shared_buffers`）をミスした際の物理ページ読み取りがすべてストレージノードへのネットワーク通信（0.4ms〜1.2ms）になります。第6章のワーキングセット設計を怠り毎秒 50,000回のキャッシュミス（月間約 1,300億 I/O）を起こすと、従量 I/O 課金プラン（Aurora Standard）では I/O 料金だけで月額数千〜数万ドルに達します。',
        },
        {
          type: 'paragraph',
          text: 'I/O 課金がコンピュート＋ストレージ合計費用の約 25% を超えるワークロードでは、Aurora I/O-Optimized への切り替えが損益分岐点になります。なお AlloyDB や Cloud SQL Enterprise Plus では、高速ローカル NVMe キャッシュ層がこのネットワーク読取を吸収します。',
        },
        {
          type: 'paragraph',
          text: 'さらに重要なのがエンジン既定値の補正です。PostgreSQL 17 や MySQL 8.4 の出荷時デフォルトには、磁気ディスク（HDD）時代の保守的な値が残っています。クラウド SSD 環境では以下のパラメータを実プロビジョニング性能に合わせて引き上げます。',
        },
        {
          type: 'code',
          language: 'sql',
          label: '20TB クラウドSSD環境で必ず見直す I/O・コスト関連パラメータ',
          code: `-- PostgreSQL 17: HDD前提のコスト比(4.0)と並列I/O数(1)をクラウドSSD向けに補正し、WALをLZ4圧縮
ALTER SYSTEM SET random_page_cost = 1.1;            -- ネットワーク分散ストレージでは 1.1〜1.3
ALTER SYSTEM SET effective_io_concurrency = 200;    -- Bitmap Heap Scan の非同期先読み数
ALTER SYSTEM SET maintenance_io_concurrency = 100;  -- VACUUM / リカバリ時の先読み並列度
ALTER SYSTEM SET maintenance_work_mem = '2GB';      -- 大規模 CREATE INDEX / VACUUM の高速化
ALTER SYSTEM SET wal_compression = 'lz4';           -- 転送WAL容量を半減しAZ間帯域を節約

-- MySQL 8.4 (RDS EBS 等): プロビジョニングIOPSに合わせてフラッシュ上限を引上げ、BinlogをZSTD圧縮
SET PERSIST innodb_io_capacity = 4000;              -- 既定200ではダーティページ書出しが追いつかない
SET PERSIST innodb_io_capacity_max = 8000;          -- 割当IOPSの50%〜75%を目安に設定 (Auroraでは不要)
SET PERSIST binlog_transaction_compression = ON;    -- 大量バッチ時のBinlog転送サイズを大幅圧縮`,
        },
      ],
    },
    {
      id: 'read-replica-ceiling-and-sharding',
      heading: '3. リードレプリカの壁とシャーディング判断基準',
      blocks: [
        {
          type: 'paragraph',
          text: 'トラフィック増加に対して「リードレプリカ（読み取り専用レプリカ）を10台並べればスケールする」と考えるのは危険です。ディスク直結型のレプリケーションでは、プライマリで行われた `INSERT` / `UPDATE` / `DELETE` の全変更ストリーム（WAL / Binlog）を、すべてのレプリカが 100% 自分のディスクへ再実行しなければなりません。',
        },
        {
          type: 'paragraph',
          text: 'プライマリが毎秒 15,000 Write IOPS を使っていれば、各レプリカも参照クエリを1本も処理しないうちから 15,000 Write IOPS を同期適用だけで消費します。分散ストレージ型（Aurora / AlloyDB）でも、ロック管理とトランザクション順序確定を担う Writer ノードは単一（最大 128〜192 vCPU クラス）という物理上限があります。',
        },
        {
          type: 'paragraph',
          text: 'だからといって安易に水平シャーディング（複数プライマリへのデータ分割）へ踏み切ってはいけません。シャーディングを導入した瞬間、クロスシャード `JOIN`、2PC（二相コミット）による分散トランザクション、全シャード同時のスキーマ変更、一貫性のあるバックアップ取得など、開発・運用の複雑度が桁違いに跳ね上がるからです。シャーディングは以下の4段階をすべて使い切ってなお単一 Writer の書き込み限界を突破する場合の最終手段とします。',
        },
        {
          type: 'code',
          language: 'text',
          label: 'シャーディングに踏み切る前に必ず消化すべき4段階のスケールラダー',
          code: `Step 1. 書き込み増幅の除去 : 未使用セカンダリインデックスの削除 (インデックス1本削減 = INSERT時のランダム更新1回削減)、HOT更新最適化
Step 2. 垂直スケールと接続制御 : 最大クラスへのスケールアップ + PgBouncer / ProxySQL による接続数絞り込み + 遅延許容参照のリードレプリカ分離
Step 3. 月次パーティション＋Cold退避 : 第6章の Parquet 階層化で RDBMS 保有量を 20TB → Hot 2TB へ圧縮
Step 4. 機能別の垂直DB分割 : 高頻度追記の events 系DBと、強整合が必要な tenants / billing_headers 系DBを別クラスタへ分離`,
        },
        {
          type: 'paragraph',
          text: '上記4段階を経ても単一プライマリの書き込みスループット（目安として持続数万 Write TPS 以上、または Hot 層だけで数十TB超）が飽和する場合に初めて水平シャーディングを選択します。このとき成否の9割を決めるのが「シャードキー（Shard Key）」の選定です。',
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'マルチテナント業務では tenant_id コロケーションが鉄則',
          body: '`tenants`、`billing_headers`、`billing_items`、`events` がすべて `tenant_id` を持つ B2B システムでは、Vitess（MySQL）、Citus（PostgreSQL）、またはアプリ層のルーティングで `tenant_id` シャーディングを行います。同一テナントの親子を同じシャードへ同居（Co-location）させれば、業務トランザクションも親子 `JOIN` も 99% が単一シャード内で完結します。上位 1% の超巨大テナント（Whale Tenant）による偏りを防ぐため、専用シャードへ隔離できるディレクトリ（ルーティング表）方式の併用が定石です。',
        },
      ],
    },
  ],
};
