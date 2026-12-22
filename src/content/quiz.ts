import type { QuizQuestion } from '@/types/domain';

export const QUIZ_QUESTIONS: QuizQuestion[] = [
  // Chapter 1: 物理構造 (3 questions)
  {
    id: 'q-ch1-1',
    chapterId: 'ch1-storage',
    engine: 'mysql',
    prompt:
      'MySQL（InnoDB）の大規模テーブルで主キーを `BIGINT` から `CHAR(36)` の UUIDv4 に変更し、セカンダリインデックスを5本貼ったところ、書き込み性能が大幅に低下し、全インデックスの合計サイズも急増しました。直接の原因として最も適切なものはどれですか？',
    choices: [
      'UUIDv4はランダム挿入によりクラスタ化インデックスのページ分割を頻発させ、かつ36バイトの主キー値が5本すべてのセカンダリインデックスのリーフにコピーされるため',
      'InnoDBは `CHAR` 型の主キーに対してB+Treeを構築できず、ハッシュインデックスにフォールバックするため',
      'UUIDv4を使うとInnoDBのページサイズが16KBから8KBに縮小され、ページ数が倍増するため',
      'セカンダリインデックスのリーフにヒープのCTID（6バイト）と `CHAR(36)` の両方が重複保存されるため',
    ],
    correctIndex: 0,
    explanation:
      'InnoDBではテーブル本体が主キー順のクラスタ化インデックスであり、ランダムなUUIDv4は既存ページの中央への割り込みによるページ分割・断片化を引き起こします。さらに、すべてのセカンダリインデックスのリーフに主キー値がそのまま格納されるため、主キーの肥大化が全インデックスへ波及します。',
  },
  {
    id: 'q-ch1-2',
    chapterId: 'ch1-storage',
    engine: 'both',
    prompt:
      'セカンダリインデックス経由で1行を取得するときの「テーブル本体への引き戻し」の仕組みについて、PostgreSQLとMySQL（InnoDB）の違いを正しく説明しているのはどれですか？',
    choices: [
      '両方ともセカンダリインデックスのリーフに主キー値を持ち、主キーインデックスを再探索する',
      'PostgreSQLはセカンダリインデックスからCTID（物理位置）を得てヒープページを直接参照し、InnoDBは主キー値を得てクラスタ化B+Treeを再度探索する',
      'InnoDBはセカンダリインデックスに物理ページ番号を持ち、PostgreSQLは主キー値でクラスタ化ヒープを再探索する',
      'PostgreSQLではセカンダリインデックスのリーフに行の全カラムが必ずコピーされるため本体参照は発生しない',
    ],
    correctIndex: 1,
    explanation:
      'PostgreSQLのインデックスリーフにはヒープ上の物理位置（CTID）が入るため直接ヒープページへアクセスします。InnoDBのセカンダリインデックスリーフには主キー値が入り、その主キーでクラスタ化B+Treeをもう一度たどる（ダブルルックアップ）構造です。',
  },
  {
    id: 'q-ch1-3',
    chapterId: 'ch1-storage',
    engine: 'both',
    prompt:
      '分散システムで衝突しないIDを主キーにしたいが、B+Treeのページ分割とキャッシュ効率低下を最小限に抑えたい場合、実務で最も適した設計はどれですか？',
    choices: [
      'ランダム生成のUUIDv4を `VARCHAR(36)` で主キーにする',
      '時刻プレフィックスを持つUUIDv7（またはULID）をバイナリ型（PostgreSQLの `uuid` 型 / MySQLの `BINARY(16)`）で主キーにする',
      '主キーを一切定義せず、全検索をセカンダリインデックスだけで行う',
      '主キーをMD5ハッシュ文字列にして全ページへ均等に分散書き込みする',
    ],
    correctIndex: 1,
    explanation:
      'UUIDv7やULIDは上位ビットにタイムスタンプを持つため、新規挿入がほぼ単調増加となりB+Treeの右端ページへ集中します。さらに16バイトのバイナリ型で格納することで、文字列（36バイト）よりインデックスサイズとメモリ消費を大きく抑えられます。',
  },

  // Chapter 2: インデックスと実行計画 (3 questions)
  {
    id: 'q-ch2-1',
    chapterId: 'ch2-indexes',
    engine: 'both',
    prompt:
      '次のSQLを高速化するために1本だけ複合インデックスを作成します。最も探索範囲を狭くでき、追加のソート（Sort / filesort）も回避できるインデックス定義はどれですか？',
    code: `SELECT id, total_amount
FROM orders
WHERE status = 'paid'
  AND created_at >= '2025-04-01'
ORDER BY created_at DESC
LIMIT 50;`,
    choices: [
      '`(created_at, status)`',
      '`(status, created_at)`',
      '`(total_amount, status, created_at)`',
      '`(id, status, created_at)`',
    ],
    correctIndex: 1,
    explanation:
      '等価条件（`status = \'paid\'`）を左、範囲条件かつ `ORDER BY` 対象の列（`created_at`）を右に置いた `(status, created_at)` が最適です。`status = \'paid\'` の区画内で `created_at` が既にソートされているため、後ろから50件読むだけでソートなしに完了します。',
  },
  {
    id: 'q-ch2-2',
    chapterId: 'ch2-indexes',
    engine: 'postgres',
    prompt:
      'PostgreSQLでカバリングインデックスを作成し、`EXPLAIN (ANALYZE, BUFFERS)` で `Index Only Scan` が選ばれました。しかし `Heap Fetches: 120000` と表示され、期待したほど速くなりません。最も可能性が高い原因と対策はどれですか？',
    choices: [
      'PostgreSQLは `Index Only Scan` でも常に全行のヒープを読む仕様なので高速化できない',
      'テーブルのVisibility Mapが未更新（`VACUUM` が追いついていない）のため可視性確認でヒープ参照が発生している。`VACUUM` 実行と `autovacuum` 調整を行う',
      '`shared_buffers` が大きすぎるためOSキャッシュと競合している。`shared_buffers` を16MBまで減らす',
      '`ORDER BY` 句に `DESC` を指定すると必ずHeap Fetchesが発生するため `ASC` に変更する',
    ],
    correctIndex: 1,
    explanation:
      'PostgreSQLのインデックスにはMVCCの可視性情報が含まれないため、Visibility MapでAll-Visibleになっていないページはヒープを確認しに行きます（Heap Fetches）。`VACUUM` によってVisibility Mapが更新されるとHeap Fetchesが0に近づき、本来の `Index Only Scan` の速度が出ます。',
  },
  {
    id: 'q-ch2-3',
    chapterId: 'ch2-indexes',
    engine: 'both',
    prompt:
      '1,000万行の記事テーブルで `ORDER BY created_at DESC, id DESC LIMIT 20 OFFSET 500000` が数秒かかっています。最も根本的な改善策はどれですか？',
    choices: [
      '`OFFSET` の上限を500000に固定してクエリキャッシュに期待する',
      '前ページ末尾の `(created_at, id)` を `WHERE` 条件に渡すKeysetページネーションへ書き換える',
      '`LIMIT` を20から200に増やして1回あたりの取得効率を上げる',
      '`created_at` にハッシュインデックスを貼る',
    ],
    correctIndex: 1,
    explanation:
      '`OFFSET 500000` は先頭から500,020件を実際に読み捨てるためページが深くなるほど線形に遅くなります。Keysetページネーションに書き換え、PostgreSQLでは `WHERE (created_at, id) < (?, ?)`、MySQL 8.4の `DESC` 複合インデックスでは展開形の `WHERE created_at <= ? AND (created_at < ? OR id < ?)` を指定すれば、B-Treeから直接目的位置へシークでき、深いページでも数ミリ秒で返ります。',
  },

  // Chapter 3: MVCC・肥大化・ロック (3 questions)
  {
    id: 'q-ch3-1',
    chapterId: 'ch3-mvcc',
    engine: 'postgres',
    prompt:
      'PostgreSQLで10万行しかないジョブ状態テーブルが、高頻度の `UPDATE` を続けた結果10GB以上に肥大し、単純な `SELECT` まで極端に遅くなりました。さらに長時間アイドル状態のまま開いたトランザクション（`idle in transaction`）が1本残っています。何が起きていますか？',
    choices: [
      '古いスナップショットを持つ長時間トランザクションが `xmin` を固定し、`autovacuum` がデッドタプルを回収できなくなっている',
      'PostgreSQLのUndoログが10GBの上限に達し、ヒープファイルへ溢れ出している',
      '`idle in transaction` がテーブル全体に `ACCESS EXCLUSIVE` ロックを保持しているため',
      'HOT更新が効きすぎてページ内の空き領域がゼロになったため',
    ],
    correctIndex: 0,
    explanation:
      'PostgreSQLのMVCCは `UPDATE` のたびに新タプルを追記します。古いトランザクションが1本でも残っていると、それより新しいデッドタプルを `VACUUM` が回収できず、テーブル肥大（Bloat）が止まらなくなります。`idle_in_transaction_session_timeout` の設定が有効です。',
  },
  {
    id: 'q-ch3-2',
    chapterId: 'ch3-mvcc',
    engine: 'postgres',
    prompt:
      'PostgreSQLで頻繁に `UPDATE` される `retry_count` 列があり、この列にはインデックスを貼っていません。更新負荷とインデックス肥大を抑えるHOT更新（Heap-Only Tuple）を発動させやすくする設定はどれですか？',
    choices: [
      '`retry_count` にB-Treeインデックスを追加する',
      'テーブルの `fillfactor` を 70〜85 程度に設定し、各ヒープページに新タプル用の空き領域を残す',
      '分離レベルを `SERIALIZABLE` に変更する',
      '`autovacuum` を無効化してページ分割を防ぐ',
    ],
    correctIndex: 1,
    explanation:
      'HOT更新は「インデックス列を変更しない」かつ「同一ヒープページ内に新タプルを置く空きがある」ときに発動します。既定の `fillfactor = 100` ではページが満杯になりやすくHOTが失敗するため、更新頻度の高いテーブルでは `fillfactor` を下げて余白を確保します。',
  },
  {
    id: 'q-ch3-3',
    chapterId: 'ch3-mvcc',
    engine: 'mysql',
    prompt:
      'MySQL（InnoDB、既定の `REPEATABLE READ`）で、存在しないキー範囲に対する `SELECT ... FOR UPDATE` を複数セッションが同時実行した直後に、別キーの `INSERT` を実行したらデッドロックが頻発しました。主な原因はどれですか？',
    choices: [
      'InnoDBの `REPEATABLE READ` ではギャップロックがかかり、複数セッションが同じ隙間に互いに両立するギャップロックを取得した後、互いのギャップロック解放を待ちながら `INSERT` インテンションロックを取ろうとしたため',
      'InnoDBは `SELECT` 文でも必ずテーブル全体のロックを取得するため',
      'MySQLはデッドロック検知機能を持たず、常にランダムにトランザクションを失敗させるため',
      'Undoログが満杯になり `INSERT` が書き込めなくなったため',
    ],
    correctIndex: 0,
    explanation:
      'InnoDBの `REPEATABLE READ` ではファントム防止のためギャップロックが取得されます。ギャップロック同士は互いに両立しますが、その隙間への `INSERT` はブロックされるため、複数セッションがギャップロックを取った後に `INSERT` すると典型的なデッドロックが起きます。業務要件が許せば `READ COMMITTED` の採用が有効です。',
  },

  // Chapter 4: パーティショニング・バルク・DDL (3 questions)
  {
    id: 'q-ch4-1',
    chapterId: 'ch4-partition-bulk',
    engine: 'both',
    prompt:
      '`created_at` で月別レンジパーティショニングされたイベントテーブルに対し、2025年4月分だけを集計したいと考えています。パーティションプルーニングが確実に効くクエリはどれですか？',
    choices: [
      "SELECT count(*) FROM events WHERE TO_CHAR(created_at, 'YYYY-MM') = '2025-04';",
      "SELECT count(*) FROM events WHERE created_at >= '2025-04-01' AND created_at < '2025-05-01';",
      "SELECT count(*) FROM events WHERE EXTRACT(YEAR FROM created_at) = 2025 AND EXTRACT(MONTH FROM created_at) = 4;",
      "SELECT count(*) FROM events WHERE DATE_ADD(created_at, INTERVAL 1 DAY) >= '2025-04-02';",
    ],
    correctIndex: 1,
    explanation:
      'パーティションプルーニングはパーティションキー列をそのまま定数・パラメータと範囲比較したときに効きます。`TO_CHAR` や `EXTRACT` などの関数で列を加工するとオプティマイザが対象パーティションを特定できず、全パーティション走査になります。',
  },
  {
    id: 'q-ch4-2',
    chapterId: 'ch4-partition-bulk',
    engine: 'both',
    prompt:
      '初期移行で500万件のCSVデータを新規テーブルへ最速で投入したい場合、最も効率のよい手順の組み合わせはどれですか？',
    choices: [
      '先にセカンダリインデックスを5本すべて作成し、オートコミットONで1行ずつ `INSERT` する',
      'セカンダリインデックスを張る前に `COPY` / `LOAD DATA INFILE`（またはチャンク化したバルク `INSERT`）で投入し、完了後にインデックスを作成する',
      '1行 `INSERT` のたびに `VACUUM` / `OPTIMIZE TABLE` を実行する',
      'パーティションを1日ごとに3,650個作成してから1行ずつ `INSERT` する',
    ],
    correctIndex: 1,
    explanation:
      '1行ごとのオートコミット `INSERT` は毎回パースとWAL/Redoのfsyncが発生して極端に遅くなります。専用バルクロード（`COPY` / `LOAD DATA`）でデータ本体を一括投入し、最後にソートベースでセカンダリインデックスを一括構築するのが最速です。',
  },
  {
    id: 'q-ch4-3',
    chapterId: 'ch4-partition-bulk',
    engine: 'both',
    prompt:
      '本番DBで `ALTER TABLE` やDDLを実行した際、DDL自体は軽量なはずなのに、数秒後にサイト全体の通常 `SELECT` / `UPDATE` がすべてタイムアウトし始めました。何が起きた可能性が最も高いですか？',
    choices: [
      'DDLが開始時に必要な強いロック（排他MDL / `ACCESS EXCLUSIVE`）の取得で、先行する長時間 `SELECT` の完了待ちに入り、その後続の通常クエリがすべてDDLの後ろに並んだ（ロック待ち連鎖）',
      'DDL実行中は自動的にバッファプールが0MBにクリアされるため',
      'DDLを実行すると必ずテーブル全体が再パーティショニングされるため',
      'レプリカ側からの問い合わせがプライマリのDDLを無限ループさせたため',
    ],
    correctIndex: 0,
    explanation:
      'メタデータロック（MDL）や `ACCESS EXCLUSIVE` ロックは、先行する長時間クエリが終わるまで待機します。その間、後続の通常クエリもロック待ちキューの後ろに並ぶため、サービス全体が詰まります。本番DDLでは必ず `lock_timeout` / `lock_wait_timeout` を短く設定してリトライ設計にします。',
  },

  // Chapter 5: 運用・チューニング (3 questions)
  {
    id: 'q-ch5-1',
    chapterId: 'ch5-ops',
    engine: 'postgres',
    prompt:
      'RAM 32GBのPostgreSQL専用サーバーで、ソートを速くしようと `work_mem = 2GB`、最大接続数 `max_connections = 200` に設定したところ、ピーク時にOSのOOM KillerでPostgreSQLが落ちました。原因として正しいものはどれですか？',
    choices: [
      '`shared_buffers` が32GBを超えていたため',
      '`work_mem` はサーバー全体の上限ではなく「1クエリ内のソート/ハッシュ操作ごと」に確保されるため、同時実行数が増えるとメモリ使用量が急増しRAMを超過した',
      '`work_mem` を2GBにするとWALファイルがすべてメモリ上に展開されるため',
      'PostgreSQLでは `work_mem` の上限が64MBにハードコードされているため',
    ],
    correctIndex: 1,
    explanation:
      '`work_mem` は接続単位ですらなく、1クエリ内の各ソート・ハッシュノードごとに確保されます。複雑なクエリが数十並列で走ると、`work_mem × 操作数 × 同時クエリ数` が一気にRAMを食い潰します。通常は数十MB程度に抑え、重いバッチだけセッション単位で `SET LOCAL work_mem` します。',
  },
  {
    id: 'q-ch5-2',
    chapterId: 'ch5-ops',
    engine: 'both',
    prompt:
      'データベースがコミット時にデータファイル（ランダムなページ）を直接ディスクへ書き戻さず、まずWAL / Redo Logへ書き込む最大の理由はどれですか？',
    choices: [
      'WAL / Redo Logはシーケンシャル書き込みで高速に永続化でき、クラッシュ時もログ再生でコミット済みデータを復元できるため',
      'WAL / Redo Logに書けばデータファイルへの反映は永久に不要になるため',
      'WAL / Redo Logはメモリ上だけに置かれディスクI/Oが発生しないため',
      'セカンダリインデックスの検索をWAL経由で行うほうが速いため',
    ],
    correctIndex: 0,
    explanation:
      'ランダムなデータページをコミットのたびにディスクへ同期するとI/Oが破綻します。変更差分だけをシーケンシャルにWAL/Redoへ書き出して永続性（Durability）を担保し、ダーティページ本体はチェックポイントでまとめて非同期フラッシュするのが現代RDBMSの基本設計です。',
  },
  {
    id: 'q-ch5-3',
    chapterId: 'ch5-ops',
    engine: 'both',
    prompt:
      '読み取り負荷分散のためリードレプリカを導入したところ、「ユーザーが設定を保存した直後の画面遷移で、変更前の古い設定が表示される」という不具合が時折発生します。最も適切な対処はどれですか？',
    choices: [
      'レプリカのバッファプールを2倍に増やす',
      '更新直後の自ユーザー参照など強い整合性（Read-Your-Writes）が必要な読み取りはプライマリへ向けるようルーティングを分ける',
      'レプリカに対して毎回 `ANALYZE` を実行してから `SELECT` する',
      'すべての `SELECT` に `FOR UPDATE` を付けてレプリカで実行する',
    ],
    correctIndex: 1,
    explanation:
      '非同期レプリケーションではプライマリへのコミットとレプリカへの反映の間に必ず遅延が生じます。更新直後の読み取りや在庫・残高確認など最新値が必要なクエリはプライマリへ向け、数秒の遅延を許容できる参照だけをレプリカへ逃がすのが定石です。',
  },

  // Chapter 6: 20TB級アーキテクチャと階層化設計 (3 questions)
  {
    id: 'q-ch6-1',
    chapterId: 'ch6-20tb-architecture',
    engine: 'both',
    prompt:
      'RAM 256GBの本番DBで、`events` テーブル全体が8TBから20TBへ成長したある週を境に、クエリ内容や秒間リクエスト数は変わっていないのにINSERTと直近検索のレイテンシが数ミリ秒から数百ミリ秒へ急悪化し、ディスク読み取りIOPSが上限に達しました。直接の原因と対策として最も適切なものはどれですか？',
    choices: [
      'テーブル全体の単一B-Treeインデックスが肥大化し、頻繁にアクセスされるワーキングセットのページ群がバッファキャッシュから溢れてランダムディスクReadが多発した。時系列パーティショニングでHot領域のインデックスをメモリ内に収める',
      'テーブルサイズが16TBを超えるとB-Treeの階層が100段以上に急増する仕様のため、ハッシュインデックスへ全面移行する',
      'OSが20TB以上のボリュームでページキャッシュを自動停止するため、work_memを128GBへ引き上げる',
      '統計情報のサンプリング不足が原因なので、毎分フルテーブルスキャンでANALYZEを実行する',
    ],
    correctIndex: 0,
    explanation:
      '総データ量そのものよりも、日常的に読み書きされるテーブルとインデックスのページ集合（ワーキングセット）がRAMに収まるかどうかが性能の境界を決めます。単一巨大B-Treeがメモリから溢れるとキャッシュミスによるランダムI/Oが急増するため、月次や週次のパーティショニングで直近Hotパーティションのインデックスをメモリ内に保つ設計が有効です。',
  },
  {
    id: 'q-ch6-2',
    chapterId: 'ch6-20tb-architecture',
    engine: 'both',
    prompt:
      '20TBの `events` テーブルから保持期間を過ぎた月次データをオブジェクトストレージ上の `archive_logs` 用Parquetへ退避し、DBから削除するバッチを運用します。途中失敗時のリトライでも重複や欠損を起こさず（冪等）、本番クエリをブロックしない手順はどれですか？',
    choices: [
      '毎月1日に単一トランザクションで数億行の `DELETE FROM events WHERE created_at < ...` を実行し、失敗したらロールバックする',
      '対象月パーティションを `DETACH PARTITION CONCURRENTLY` 等で本体から切り離して静止状態にし、月単位の決定論的パスへ書き出して件数・チェックサム照合が完了した後に `DROP TABLE` する',
      'DELETEトリガー内で1行ごとに外部オブジェクトストレージのHTTP APIを同期呼び出しする',
      '親テーブルに排他ロックをかけたまま数時間かけて全件ダンプし、完了直後にTRUNCATEする',
    ],
    correctIndex: 1,
    explanation:
      '数億行の大量DELETEはWAL/Undo肥大と長時間ロックやBloatを引き起こします。先にパーティションを切り離せば対象データは更新されない静止テーブルになるため、同じ出力先への上書きエクスポートと件数検証を何度でも安全に再実行でき、検証完了後にメタデータ操作だけで即座に領域解放できます。',
  },
  {
    id: 'q-ch6-3',
    chapterId: 'ch6-20tb-architecture',
    engine: 'both',
    prompt:
      '`events` と `orders` への書き込みが毎秒5万行に達し、プライマリDBのWAL / Redo書き込みとセカンダリインデックス更新のディスクIOPSが飽和しています。「リードレプリカを3台から10台へ増やして書き込み負荷を分散しよう」という提案に対する正しい判断はどれですか？',
    choices: [
      'リードレプリカを増やせばプライマリの書き込みトランザクションも自動的に10台へ均等分配されるため妥当である',
      '各リードレプリカはプライマリと同じ変更ログを全量再生するため書き込みIOPSは減らない。不要インデックス削除やCold分離を先行し、それでも単一プライマリ限界を超えるなら `tenant_id` 等でのシャーディングを検討する',
      'リードレプリカを同期レプリケーションへ変更すればプライマリのディスク書き込みが不要になる',
      '主キーをランダムなUUIDv4へ変更すればページアクセスが分散して書き込みIOPSが減少する',
    ],
    correctIndex: 1,
    explanation:
      'リードレプリカは読み取りクエリしか分散できず、プライマリで発生した変更はすべてのレプリカで同じように適用されます。書き込み飽和に対しては未使用セカンダリインデックスの削減、追記ログの別ストア分離、バッチ集約をまず行い、単一ノードの上限を超える場合にのみシャーディング（水平分割）を選びます。',
  },

  // Chapter 7: ストレージフットプリントと圧縮・特殊インデックス (3 questions)
  {
    id: 'q-ch7-1',
    chapterId: 'ch7-storage-footprint',
    engine: 'postgres',
    prompt:
      '100億行を格納予定のPostgreSQL `events` テーブルで、2バイト型と8バイト型が交互に並び、UUIDが `VARCHAR(36)`、状態コードが文字列で定義されていました。8バイト境界の大きい型から順に列を並べ替え、16バイト `uuid` 型と `SMALLINT` に変更して1行あたり32バイト削減したとき、得られる効果として正しいものはどれですか？',
    choices: [
      'ディスク上のテーブル本体が約320GB減るだけで、メモリキャッシュ効率やWALサイズには影響しない',
      'テーブル本体で約320GB以上削減されるうえ、8KBページあたりの格納行数が増えてキャッシュヒット率が上がり、対象列を含むインデックスとWAL出力まで連鎖的に縮小する',
      'PostgreSQLはすべての行を512バイト固定長で保存するため、物理サイズは一切変わらない',
      'カラム順を並べ替えるとSeq Scanが利用できなくなるため集計クエリは遅くなる',
    ],
    correctIndex: 1,
    explanation:
      '100億行では1行32バイトの差がテーブル本体だけで320GB以上の差になります。アライメントパディングの排除とバイナリ型採用により1ページに入るタプル数が増え、`shared_buffers` の実質保持行数、B-Treeキーサイズ、レプリケーションやバックアップで転送するWAL量まで同時に改善します。',
  },
  {
    id: 'q-ch7-2',
    chapterId: 'ch7-storage-footprint',
    engine: 'postgres',
    prompt:
      '15TBの `orders` テーブルでインデックス容量を削減しようと、ランダムな順序で頻繁に事後更新される `updated_at` 列とランダム分布の `tenant_id` 列にそれぞれ `BRIN` インデックスを作成しました。しかし検索速度がフルスキャンとほぼ変わりません。原因はどれですか？',
    choices: [
      'BRINインデックスは1テーブルあたり100万行を超えると自動的に無効化されるため',
      'BRINは連続する物理ページ範囲ごとの最小値と最大値だけを持つため、物理格納順と列値の相関が低いテーブルでは大半のページ範囲を除外できず再スキャンが発生するため',
      'BRINインデックスを使うにはSELECT文に毎回インデックスヒント句が必須なため',
      'BRINは文字列型の列にしか作成できない仕様のため',
    ],
    correctIndex: 1,
    explanation:
      'BRIN（Block Range Index）は数MBから数十MBの極小サイズで運用できますが、追記専用ログの `created_at` のように物理ページ順と値が単調に並ぶ列でのみ威力を発揮します。UPDATEで物理位置が散らばる列やランダムな `tenant_id` では各ブロック範囲のmin/maxが重なり、ほぼ全ブロックを読む結果になります。',
  },
  {
    id: 'q-ch7-3',
    chapterId: 'ch7-storage-footprint',
    engine: 'postgres',
    prompt:
      '50億行の `archive_logs` テーブルに平均4KBのJSONテキスト列があり、日常のワーカー処理では全体の0.2%しか存在しない `status = \'failed\'` の行だけを高速に抽出したいです。PostgreSQL 17で容量とI/Oを最小化する設計はどれですか？',
    choices: [
      'JSONテキスト列全体にGINインデックスを作成し、`status` 列単体に通常のB-Treeインデックスを作成する',
      'JSONテキスト列のTOAST圧縮方式に高速な `lz4` を設定して一覧クエリでは不要な長大列をSELECTせず、抽出用には `WHERE status = \'failed\'` 条件付きの部分インデックスを作成する',
      'TOASTを避けるためテーブルの `fillfactor` を10に下げ、`status` 列にハッシュインデックスを作成する',
      '全カラムを1本の複合カバリングインデックスに含めてヒープ参照をゼロにする',
    ],
    correctIndex: 1,
    explanation:
      '2KB前後を超える可変長データはTOAST領域へ圧縮格納され、その列をSELECTしない限りTOASTページは読み込まれません。`lz4` 圧縮で格納サイズと展開CPUを抑えつつ、0.2%の希少状態だけに絞った部分インデックス（Partial Index）を張れば、インデックスサイズを数百分の1に保ったまま高速にシークできます。',
  },

  // Chapter 8: 巨大テーブルの無停止運用と保守 (3 questions)
  {
    id: 'q-ch8-1',
    chapterId: 'ch8-giant-table-ops',
    engine: 'postgres',
    prompt:
      '50億行・6TBのPostgreSQL `orders` テーブルを既定の `autovacuum_vacuum_scale_factor = 0.2` で運用していたところ、通常のautovacuumが長期間走らず、ある日 `age(relfrozenxid)` が上限に達して周回防止（anti-wraparound）の巨大VACUUMが起動しI/Oを長時間圧迫しました。適切な予防設定はどれですか？',
    choices: [
      'autovacuumを完全にオフにし、年1回の深夜メンテナンスで `VACUUM FULL` を実行する',
      '巨大テーブル個別の設定で `autovacuum_vacuum_scale_factor = 0`（または0.001等の極小値）と固定行数の `autovacuum_vacuum_threshold` を指定し、少ない変更行数ごとに小刻みにVACUUMとFreezeを走らせる',
      '`shared_buffers` を128MBまで減らしてトランザクションIDの消費を止める',
      '分離レベルを `SERIALIZABLE` に変更して `relfrozenxid` の更新を不要にする',
    ],
    correctIndex: 1,
    explanation:
      '50億行のテーブルで `scale_factor = 0.2`（20%）のままでは、10億行が更新・削除されるまで通常のautovacuumが起動しません。巨大テーブルでは `ALTER TABLE orders SET (autovacuum_vacuum_scale_factor = 0, autovacuum_vacuum_threshold = 500000)` のように固定件数トリガーへ切り替え、追記が多い場合は `autovacuum_vacuum_insert_scale_factor` も併せて下げて日常的にFreezeを進めます。',
  },
  {
    id: 'q-ch8-2',
    chapterId: 'ch8-giant-table-ops',
    engine: 'mysql',
    prompt:
      '4TBのMySQL（InnoDB）`orders` テーブルに対し、テーブル再構築を伴うカラム型変更を無停止で実施します。プライマリ上では `ALTER TABLE ... ALGORITHM=INPLACE` が利用可能なケースでも、本番で `gh-ost` を選ぶべき主な理由はどれですか？',
    choices: [
      '`ALGORITHM=INPLACE` は100GBを超えるテーブルでは構文エラーになる制限があるため',
      'ネイティブ `ALTER TABLE` はプライマリ完了後にレプリカで単一巨大DDLとして再生され数時間のレプリケーション遅延を招くが、`gh-ost` はレプリカ遅延を監視しながらチャンク単位で自動スロットリングできるため',
      '`gh-ost` はディスク容量を一切使わずメモリ上だけで4TBのテーブル変換を完了できるため',
      '`gh-ost` は最後のテーブル切り替え時もメタデータロック（MDL）を一切取得しないため',
    ],
    correctIndex: 1,
    explanation:
      'MySQLのネイティブOnline DDLはプライマリ実行中に並行DMLを許しても、バイナリログ経由でレプリカへ渡った瞬間にレプリカ側で何時間もかけて再構築が走り、深刻なレプリケーション遅延を起こします。`gh-ost` はゴーストテーブルへの小口コピーとBinlog差分適用をスロットリング付きで進めるため、レプリカ遅延を秒単位に抑えたまま移行できます。',
  },
  {
    id: 'q-ch8-3',
    chapterId: 'ch8-giant-table-ops',
    engine: 'postgres',
    prompt:
      'PostgreSQL 17の数TBテーブルで、(1) 役目を終えた古い月次パーティション1億行の削除と、(2) 既存 `orders` テーブルへのCHECK制約追加を、どちらも本番クエリを止めずに実行したいです。最も安全な手順の組み合わせはどれですか？',
    choices: [
      '(1) 親テーブルへ `DELETE` を流した直後に `VACUUM FULL` し、(2) 通常の `ALTER TABLE ADD CONSTRAINT` を即時実行する',
      '(1) `ALTER TABLE ... DETACH PARTITION ... CONCURRENTLY` で切り離してから `DROP TABLE` し、(2) `ADD CONSTRAINT ... NOT VALID` で追加した後に別トランザクションで `VALIDATE CONSTRAINT` を実行する',
      '(1) 親テーブルごと `TRUNCATE` し、(2) 制約の代わりにアプリ側メモリだけでチェックする',
      '(1) `ACCESS EXCLUSIVE` ロックを取得してパーティションを削除し、(2) ロックを維持したまま全行スキャン検証を行う',
    ],
    correctIndex: 1,
    explanation:
      '通常の `DETACH PARTITION` は親テーブルに `ACCESS EXCLUSIVE` ロックを要求しますが、`CONCURRENTLY` を付ければ読み書きを止めずに切り離せます。制約追加も `NOT VALID` を付ければ既存数TBの全行スキャンを伴わずに一瞬で新規書き込みへの制約を有効化でき、その後の `VALIDATE CONSTRAINT` は通常の読み書きをブロックしない弱いロックで既存行を検証できます。',
  },

  // Chapter 9: クラウドマネージドDBと20TBスケール運用 (3 questions)
  {
    id: 'q-ch9-1',
    chapterId: 'ch9-cloud-managed-scale',
    engine: 'both',
    prompt:
      '一般的なブロックストレージ（EBS等）上の標準PostgreSQL / MySQLから、コンピュートとストレージを分離した分散ログストレージ型クラウドDB（Amazon Aurora / AlloyDB等）へ20TB環境を移行したところ、書き込みI/O帯域の圧迫が大幅に緩和されました。アーキテクチャ上の主因はどれですか？',
    choices: [
      '分散ログストレージ型DBはコミット時のディスク永続化を行わず、メモリのみでトランザクションを完了させるため',
      'コンピュート層からネットワーク越しに変更ログ（WAL / Redo）のみを送信しストレージ層でページを組み立てるため、`full_page_writes` やダブルライトバッファとダーティページ本体のフラッシュが不要になるため',
      '20TBの全テーブルがコンピュートノードのローカルキャッシュに常駐するため',
      'セカンダリインデックスの更新が省略され、常にフルスキャンで応答する仕組みになるため',
    ],
    correctIndex: 1,
    explanation:
      '従来のブロックストレージ構成では、チェックポイントでのダーティページ書き込みに加え、部分書き込み破損（Torn Page）を防ぐためPostgreSQLの `full_page_writes` やInnoDBのダブルライトバッファが大量のページ書き込みを発生させます。分散ログストレージ型は変更ログだけを複数AZへクォーラム書き込みしてストレージノード側でページを生成するため、書き込み増幅が劇的に減ります。',
  },
  {
    id: 'q-ch9-2',
    chapterId: 'ch9-cloud-managed-scale',
    engine: 'both',
    prompt:
      '20TBの本番DBで「誤操作によるデータ破損から目標復旧時間（RTO）30分以内、目標復旧時点（RPO）5分以内で任意時点へ戻す」要件があります。現実的なバックアップ・復旧設計はどれですか？',
    choices: [
      '毎晩 `pg_dump` / `mysqldump` で論理SQLダンプを取得し、障害時は20TB分のINSERTとインデックス作成を先頭から再実行する',
      'ストレージスナップショット（または物理ベースバックアップ）と継続的なWAL / BinlogアーカイブによるPITRや高速クローン機能を使い、定期的に復元訓練で実所要時間を検証する',
      '非同期リードレプリカを1台置いておけば誤った `DROP TABLE` や `DELETE` はレプリカに反映されないためバックアップは不要である',
      '週末ごとに全テーブルをCSVへ書き出してオブジェクトストレージに保管する',
    ],
    correctIndex: 1,
    explanation:
      '20TB規模では `pg_dump` や `mysqldump` による論理リストアとインデックス再構築に丸一日以上かかり、RTO 30分は到底達成できません。CoW（Copy-on-Write）ストレージスナップショットや物理バックアップと継続的ログアーカイブによるPITR（Point-in-Time Recovery）を採用する必要があります。なお通常のレプリカは誤ったDROPやDELETEも即座に再生してしまうためバックアップの代替にはなりません。',
  },
  {
    id: 'q-ch9-3',
    chapterId: 'ch9-cloud-managed-scale',
    engine: 'both',
    prompt:
      'クラウドマネージドDBで20TBボリュームを運用中、月末集計とアプリのオートスケールが重なったタイミングで、DBのCPU使用率は20%台なのに全クエリが急減速しました。ストレージのスループット上限（MB/s）到達と接続数3,000本超えが同時に観測されています。適切な対策はどれですか？',
    choices: [
      'DBインスタンスのvCPU数だけを倍増させ、`max_connections` を30,000へ引き上げる',
      'ストレージのプロビジョンドIOPS・スループット帯域を実測ピークに合わせて引き上げつつ不要スキャンを削り、前段にコネクションプーラを導入してDBの同時アクティブ実行数を制限する',
      'トランザクションをすべてオートコミットOFFの長時間接続に切り替えてコネクションを維持する',
      'OSキャッシュを効かせるためにバッファプールや `shared_buffers` を数MBまで縮小する',
    ],
    correctIndex: 1,
    explanation:
      'クラウドブロックストレージにはIOPS上限とは別にスループット（MB/s）上限やバースト枠があり、大きなシーケンシャル読み取りやVACUUMが重なるとCPUが余っていてもI/O帯域で詰まります。帯域プロビジョニングとスキャン量削減に加え、PgBouncerやProxySQL等のプーラで数千のアプリ接続を数十〜数百の実行コネクションへ集約することが不可欠です。',
  },
];
