import type { Chapter } from '@/types/domain';

export const ch7StorageFootprint: Chapter = {
  id: 'ch7-storage-footprint',
  number: 7,
  title: '数十億行の容量設計・圧縮・インデックス縮小',
  subtitle: '1行40バイトの重み・BRINと部分インデックス・TOAST/LZ4とページ圧縮',
  readingMinutes: 17,
  tags: ['容量設計', 'アライメント', 'BRIN', '部分インデックス', 'TOAST', 'LZ4圧縮'],
  sections: [
    {
      id: 'row-size-byte-arithmetic',
      heading: '1. 1行40バイト削減が400GBを生む行サイズ設計',
      blocks: [
        {
          type: 'paragraph',
          text: '100億行（10^10 行）の `events` や `billing_items` テーブルでは、「たった 1B の列サイズ差」が純粋な行データだけで 10GB、ページの空き領域（`fillfactor` や B+Tree 充填率）とインデックス・WAL・バックアップ世代を含めると実効 13GB〜20GB のストレージ差になります。1行あたり 40B 削れば、テーブル本体だけで 400GB 以上、システム全体で 500GB 超の容量が消えます。',
        },
        {
          type: 'paragraph',
          text: '最も削減効果が大きいのは識別子と繰り返し文字列の型選択です。UUID を文字列型 `CHAR(36)` / `VARCHAR(36)` で格納すると 36B〜37B（`utf8mb4` の固定長 `CHAR(36)` では内部バッファ確保も増加）を消費しますが、PostgreSQL のネイティブ `uuid` 型または MySQL 8.4 の `BINARY(16)`（`UUID_TO_BIN(id, 1)`）なら 16B で済みます。',
        },
        {
          type: 'paragraph',
          text: 'これだけで1列あたり 20B、100億行で 200GB の削減です。さらに `status` や `event_type`、`currency` などの定型文字列（例: `VARCHAR(32)` で平均 21B）を `SMALLINT`（2B）のコード値に置き換えれば、もう 190GB 削減できます。',
        },
        {
          type: 'paragraph',
          text: 'さらに見落とされやすいのが、エンジン固有の「行ヘッダ」と「CPU アライメントパディング」です。PostgreSQL 17 のヒープタプルは、列データが1バイトもなくても先頭に 23B の `HeapTupleHeaderData`（`t_xmin` 4B、`t_xmax` 4B、`t_cid` 4B、`t_ctid` 6B、`t_infomask` 等 5B、データ開始位置は8バイト境界で実質 24B）と、ページ先頭のラインポインタ `ItemIdData`（4B）を合わせた計 28B の固定オーバーヘッドを持ちます。',
        },
        {
          type: 'paragraph',
          text: "加えて PostgreSQL は CPU のメモリアラインメント規則に従い、型ごとに定められた内部のアライメント属性（`typalign`）に従ってゼロパディングを挿入します。`BIGINT` や `TIMESTAMPTZ`（8バイト境界: `typalign = 'd'`）、`INTEGER` や `DATE`（4バイト境界: `typalign = 'i'`）、`SMALLINT`（2バイト境界: `typalign = 's'`）の直前に自動で空白が入るため、2バイト型と8バイト型を交互に並べると1行 12B〜16B（100億行で 120GB〜160GB）を失います。",
        },
        {
          type: 'code',
          language: 'sql',
          label: 'PostgreSQL 17: 列の定義順だけで1行 16B (100億行で 160GB) 変わる例',
          code: `-- 悪い列順: 2B・4B列の直後に8B境界の列が来るたびパディングが発生 (列データ計 48B)
CREATE TABLE billing_items_padded (
  status_code  SMALLINT NOT NULL,     -- 2B + [6B padding] = 8B (offset 0)
  header_id    BIGINT NOT NULL,       -- 8B (offset 8)
  tax_category SMALLINT NOT NULL,     -- 2B + [6B padding] = 8B (offset 16)
  created_at   TIMESTAMPTZ NOT NULL,  -- 8B (offset 24)
  quantity     INTEGER NOT NULL,      -- 4B + [4B padding] = 8B (offset 32)
  amount_cents BIGINT NOT NULL        -- 8B (offset 40)
); -- ヘッダ 24B + データ 48B + ポインタ 4B = 76B/行

-- 良い列順: 8B境界 → 4B境界 → 2B境界 → 1B境界(uuid含む)・可変長列の順に配置 (列データ計 32B)
CREATE TABLE billing_items_compact (
  header_id    BIGINT NOT NULL,       -- 8B (offset 0)
  created_at   TIMESTAMPTZ NOT NULL,  -- 8B (offset 8)
  amount_cents BIGINT NOT NULL,       -- 8B (offset 16)
  quantity     INTEGER NOT NULL,      -- 4B (offset 24)
  status_code  SMALLINT NOT NULL,     -- 2B (offset 28)
  tax_category SMALLINT NOT NULL      -- 2B (offset 30, パディング合計 0B!)
); -- ヘッダ 24B + データ 32B + ポインタ 4B = 60B/行 → 1行あたり 16B 削減 (100億行で 160GB 節約)`,
        },
        {
          type: 'compareTable',
          title: '1行あたりの内部ヘッダと列配置オーバーヘッドの比較',
          rows: [
            {
              aspect: '行ヘッダ＋MVCC管理列',
              postgres: 'ラインポインタ 4B ＋ タプルヘッダ 23B（アライン後 24B）＝ 計 28B',
              mysql: 'レコードヘッダ 5B（次行オフセット2B含む）＋ 隠し列 `DB_TRX_ID` (6B) ＋ `DB_ROLL_PTR` (7B) ＝ 計 18B',
            },
            {
              aspect: '列間のアライメント空白',
              postgres: '発生する（8B → 4B → 2B → 1B / uuid / 可変長 の降順配置で回避可能）',
              mysql: '発生しない（`ROW_FORMAT=DYNAMIC` ではバイト単位で隙間なくパック格納）',
            },
            {
              aspect: 'NULL 許容列のコスト',
              postgres: '1列でも NULL が存在すると行ヘッダに NULL ビットマップ（8列ごと 1B、境界切上げで +4〜8B）が付与',
              mysql: 'NULL 許容列の数に応じたビットマップ（`ceil(N/8)` バイト）がレコードヘッダに付与',
            },
            {
              aspect: '主キー省略時の暗黙コスト',
              postgres: '追加列なし（ただしレプリケーション識別や検索のため明示PKを推奨）',
              mysql: 'NOT NULL UNIQUE 列もない場合、内部 6B の `DB_ROW_ID` が自動追加され、グローバル採番ミューテックス競合の原因になる',
            },
          ],
        },
      ],
    },
    {
      id: 'index-footprint-brin-partial',
      heading: '2. InnoDBセカンダリ肥大の計算式とBRIN・部分インデックス',
      blocks: [
        {
          type: 'paragraph',
          text: '20TB 規模のデータベースでは、テーブル本体以上にメモリを圧迫するのがインデックスの総容量です。特に MySQL（InnoDB）では、すべてのセカンダリインデックスのリーフエントリに「クラスタ化インデックスの主キー全列」が自動付加されるため、主キーのバイト数がセカンダリインデックスの数だけ掛け算で効いてきます。',
        },
        {
          type: 'code',
          language: 'text',
          label: 'InnoDB セカンダリインデックス容量の概算式（100億行・セカンダリ4本）',
          code: `1エントリ実効サイズ ≈ (インデックスキー列バイト数 + 主キー全列バイト数 + ヘッダ等 6B) / ページ充填率(0.75)

ケースA: PK が CHAR(36) UUID (36B)、セカンダリキー平均 12B の場合
  1エントリ ≈ (12 + 36 + 6) / 0.75 = 72B  → 1本あたり 720GB × 4本 = 約 2.88 TB

ケースB: PK が BIGINT (8B)、セカンダリキー平均 12B の場合
  1エントリ ≈ (12 +  8 + 6) / 0.75 = 34.7B → 1本あたり 347GB × 4本 = 約 1.39 TB
  → 主キーを 36B から 8B にするだけで、セカンダリインデックスだけで 約 1.49 TB 縮小`,
        },
        {
          type: 'paragraph',
          text: '一方、PostgreSQL には数十億行のインデックスを劇的に縮小する2つの武器があります。1つ目が `BRIN`（Block Range Index）です。追記型の `events` テーブルのように、ヒープへの物理的な格納順と `created_at` の値が強く相関（`pg_stats.correlation > 0.95`）している列では、全50億行のポインタを B-Tree に持つ必要がありません。',
        },
        {
          type: 'paragraph',
          text: '`BRIN` は連続する `pages_per_range` ページ（既定 128 ページ ＝ 1MB のヒープ区間）ごとに「その区間の最小値と最大値」だけを記録します。50億行（ヒープ約 1TB）に対する `created_at` の B-Tree は約 107GB に達しますが、`BRIN` なら約 105万区間 × 約28B ≈ 30MB と 3,500分の1以下になり、`shared_buffers` に常駐します。',
        },
        {
          type: 'figure',
          figureId: 'brin-vs-btree',
          caption: '図7-1: 50億行の時系列テーブルにおけるB-Tree（約107GB）とBRIN（約30MB）の構造差。物理格納順が時刻順なら区間サマリだけで大半のブロックを除外できる。',
        },
        {
          type: 'scenarioLink',
          scenarioId: 'brin-vs-btree-footprint',
          title: '実測シナリオで確認：BRIN と B-Tree のサイズ差と範囲検索性能',
          description: '時系列に並んだテーブルで B-Tree と BRIN のインデックス容量差、および日付範囲絞り込み時のブロック読み取り挙動を比較します。',
        },
        {
          type: 'paragraph',
          text: '2つ目の武器が「部分インデックス（Partial Index）」です。たとえば 50億行の `events` テーブルのうち、配信ワーカーがポーリングするのは未処理 `status IN (\'queued\', \'retrying\')` の 0.2%（1,000万行）だけで、残り 99.8% は処理完了済みの `processed` だとします。',
        },
        {
          type: 'paragraph',
          text: '列全体に B-Tree を貼ると 110GB を消費しますが、`WHERE` 条件付きの部分インデックスなら未処理の 0.2% だけがインデックス登録され、サイズは約 220MB に収まります。さらに完了状態（`processed`）のまま挿入・参照される行ではインデックス更新コストもゼロになります。',
        },
        {
          type: 'code',
          language: 'sql',
          label: 'PostgreSQL 17: BRIN インデックスと部分インデックスの実戦定義',
          code: `-- 1. 追記型の時系列列には BRIN を採用 (より細かく絞りたい場合は pages_per_range = 32〜64)
CREATE INDEX idx_events_created_brin
  ON events USING brin (created_at)
  WITH (pages_per_range = 64);

-- 2. 値分布が極端に偏るジョブ状態列には WHERE 付き部分インデックスを採用
CREATE INDEX idx_events_dispatch_queue
  ON events (next_retry_at, tenant_id)
  WHERE status IN ('queued', 'retrying');`,
        },
        {
          type: 'scenarioLink',
          scenarioId: 'partial-index-skew',
          title: '実測シナリオで確認：偏りのあるステータス列での部分インデックス効果',
          description: '大半が完了済みのテーブルから少数の未処理行を検索するとき、全体インデックスと部分インデックスでサイズ・更新負荷・実行計画がどう変わるかを比較します。',
        },
        {
          type: 'callout',
          tone: 'mysql',
          title: 'MySQL 8.4 では「生成列 NULL」でも B+Tree エントリは減らない点に注意',
          body: 'MySQL 8.4 は `CREATE INDEX ... WHERE ...` を持たないため、`CASE WHEN status = \'queued\' THEN next_retry_at END` の仮想生成列にインデックスを貼る手法が知られます。しかし InnoDB の B+Tree は `NULL` キーもリーフに格納するため、99.8% の `NULL` エントリが残り容量はほぼ減りません。未処理行だけを保持し完了時に `DELETE` する専用キューテーブル（`event_dispatch_queue`）へ分離するのが定石です。',
        },
      ],
    },
    {
      id: 'toast-lz4-innodb-compression',
      heading: '3. TOAST・LZ4圧縮とInnoDBページ圧縮の実務判断',
      blocks: [
        {
          type: 'paragraph',
          text: '`events` テーブルに監査用の `JSONB` や Webhook ペイロード文字列を持たせると、1行が数百バイトから数KBに膨らみます。この可変長データの圧縮と格納位置を制御しないと、高速な数値・日付列のスキャンまで巻き添えで遅くなります。',
        },
        {
          type: 'paragraph',
          text: 'PostgreSQL には `TOAST`（The Oversized-Attribute Storage Technique）があり、1タプルが約 2KB（`TOAST_TUPLE_THRESHOLD`）を超えると大きな可変長列を自動圧縮し、それでも収まらなければ別領域の `pg_toast` テーブルへ切り出します。',
        },
        {
          type: 'paragraph',
          text: 'ここで必ず変更すべきパラメータが `default_toast_compression` です。旧来の既定値 `pglz` から `lz4` へ切り替えると、同等の圧縮率を保ったまま圧縮速度が 3〜5倍、展開速度が 5〜8倍に向上し、`JSONB` 書き込み・展開時の CPU ボトルネックが解消します。',
        },
        {
          type: 'paragraph',
          text: 'ただし `TOAST` にも盲点があります。600B〜1,500B 程度の中途半端な `JSONB` 列は 2KB 閾値を超えないため、メインの 8KB ヒープページ内にそのままインライン格納されます。すると 1ページに入る行数が 80行から 6〜10行へ激減し、`JSONB` 列を読まない `SELECT tenant_id, count(*) FROM events` のページ読取量が 8倍以上に膨らみます。',
        },
        {
          type: 'paragraph',
          text: '一覧集計を高速に保つには、重いペイロードを `event_payloads (event_id PRIMARY KEY, payload JSONB COMPRESSION lz4)` のように別テーブルへ垂直分割（Vertical Splitting）し、詳細画面を開いたときだけ主キー結合で取得します。',
        },
        {
          type: 'code',
          language: 'sql',
          label: 'PostgreSQL 17: LZ4 圧縮の有効化とホットテーブルからのペイロード垂直分割',
          code: `-- クラスタまたはセッション既定の TOAST 圧縮を pglz から lz4 に変更
ALTER SYSTEM SET default_toast_compression = 'lz4';

-- スキャン対象の本体テーブルは固定長中心で超高密度に保つ (1ページに約100行格納)
CREATE TABLE events (
  created_at  TIMESTAMPTZ NOT NULL,
  tenant_id   BIGINT NOT NULL,
  event_id    BIGINT NOT NULL,
  event_type  SMALLINT NOT NULL,
  status_code SMALLINT NOT NULL,
  PRIMARY KEY (created_at, tenant_id, event_id)
) PARTITION BY RANGE (created_at);

-- 詳細参照時のみ引く JSONB ペイロードを別テーブルへ分離し、列単位でも lz4 を明示
CREATE TABLE event_payloads (
  created_at  TIMESTAMPTZ NOT NULL,
  event_id    BIGINT NOT NULL,
  payload     JSONB NOT NULL COMPRESSION lz4,
  PRIMARY KEY (created_at, event_id)
) PARTITION BY RANGE (created_at);`,
        },
        {
          type: 'paragraph',
          text: '一方、MySQL 8.4（InnoDB）でテーブル圧縮を検討する際は、2種類の圧縮方式の内部動作を厳密に区別する必要があります。旧来の `ROW_FORMAT=COMPRESSED`（`KEY_BLOCK_SIZE=8` 等）は、`innodb_buffer_pool_size` のメモリ上に「圧縮済み 8KB ページ」と「展開済み 16KB ページ」の両方を同時に保持する二重バッファリング構造になっており、メモリ不足の 20TB 環境では実効キャッシュ容量をさらに削ってしまいます。',
        },
        {
          type: 'compareTable',
          title: '圧縮アプローチ別のメモリ影響とクラウド対応比較',
          rows: [
            {
              aspect: 'エンジン標準の列圧縮',
              postgres: '`TOAST` + `COMPRESSION lz4`（約2KB超で作動、CPU負荷が極めて低い）',
              mysql: '列単位の自動透過圧縮なし（アプリ側で ZSTD/LZ4 圧縮し `VARBINARY`/`BLOB` 格納が有効）',
            },
            {
              aspect: 'ページ透過圧縮',
              postgres: '標準機能なし（ファイルシステム層または列指向アーカイブで対応）',
              mysql: '`COMPRESSION="lz4"`（Buffer Pool上は通常の 16KB のまま、ディスク書出時に圧縮後の空きブロックをOSへ返却する Hole Punch で圧縮）',
            },
            {
              aspect: '旧式圧縮の落とし穴',
              postgres: '`pglz` のままだと高スループット INSERT 時に圧縮 CPU が飽和しやすい',
              mysql: '`ROW_FORMAT=COMPRESSED` は Buffer Pool 二重保持と zlib CPU 負荷を招くため原則非推奨',
            },
            {
              aspect: 'クラウドストレージ制約',
              postgres: 'RDS / Aurora / Cloud SQL / AlloyDB すべてで `lz4` TOAST がそのまま動作',
              mysql: '`COMPRESSION="lz4"` は OS の Hole Punch 必須（RDS EBS は対応、Aurora 共有ストレージは非対応）',
            },
          ],
        },
      ],
    },
  ],
};
