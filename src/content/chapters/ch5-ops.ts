import type { Chapter } from '@/types/domain';

export const ch5Ops: Chapter = {
  id: 'ch5-ops',
  number: 5,
  title: '運用・チューニング基礎',
  subtitle: 'バッファ設計・WAL/Redoとチェックポイント・レプリケーション遅延',
  readingMinutes: 12,
  tags: ['Buffer Pool', 'shared_buffers', 'WAL', 'Redo Log', 'チェックポイント', 'レプリケーション'],
  sections: [
    {
      id: 'memory-architecture',
      heading: '1. メモリ設計の違い：Buffer Pool vs shared_buffers＋OSキャッシュ',
      blocks: [
        {
          type: 'paragraph',
          text: 'データベースの性能を最も大きく左右するのは「ホットなデータページがメモリに乗っているか（キャッシュヒット率）」です。ディスク（NVMe SSDであっても数十〜数百マイクロ秒）とメモリ（数十ナノ秒）には桁違いの速度差があります。',
        },
        {
          type: 'paragraph',
          text: 'ただし、メモリの割り当て方針はMySQL（InnoDB）とPostgreSQLで大きく異なります。InnoDBは `O_DIRECT` でOSページキャッシュをバイパスし、自前の `innodb_buffer_pool_size` に搭載メモリの60〜75%を大きく割り当てて一元管理します。',
        },
        {
          type: 'paragraph',
          text: '一方、PostgreSQLは自前の `shared_buffers` とOSのページキャッシュの「二層キャッシュ」を前提に設計されています。`shared_buffers` には通常メモリの25%前後を割り当て、残りの多くをOSページキャッシュに委ねます。また、ソートやハッシュ結合に使う `work_mem` は「1クエリ内の1操作ごと」に確保されるため、大きく設定しすぎると同時接続数倍のメモリを消費してOOMを起こします。',
        },
        {
          type: 'compareTable',
          title: 'メモリ管理と主要パラメータの対比',
          rows: [
            {
              aspect: 'データページキャッシュ',
              postgres: 'shared_buffers（RAMの約25%）＋ OSページキャッシュ',
              mysql: 'innodb_buffer_pool_size（RAMの約60〜75%、O_DIRECT推奨）',
            },
            {
              aspect: 'ソート・結合の一時メモリ',
              postgres: 'work_mem（操作ごとに確保。並列実行・同時接続数に注意）',
              mysql: 'sort_buffer_size / join_buffer_size（セッション・操作単位）',
            },
            {
              aspect: '接続あたりのメモリコスト',
              postgres: 'プロセスモデルのため接続増のコストが高い（PgBouncer等でプール推奨）',
              mysql: 'スレッドモデルだが高同時接続時はコネクションプール推奨',
            },
            {
              aspect: 'オプティマイザへのキャッシュ量ヒント',
              postgres: 'effective_cache_size（RAMの50〜75%を目安に設定）',
              mysql: 'Buffer Poolサイズ等から自動計算',
            },
          ],
        },
      ],
    },
    {
      id: 'wal-redo-checkpoint',
      heading: '2. Redo Log / WAL とチェックポイント・クラッシュリカバリ',
      blocks: [
        {
          type: 'paragraph',
          text: 'UPDATEやINSERTがコミットされるたびに、テーブル本体やインデックスのランダムなデータページを毎回ディスクへ書き戻すと、ランダムI/Oがボトルネックになってスループットが出ません。',
        },
        {
          type: 'paragraph',
          text: 'そこで両エンジンとも「先行書き込みログ（WAL: Write-Ahead Logging / InnoDBではRedo Log）」を使います。コミット時には、変更内容のログだけをシーケンシャルにディスクへ永続化し、メモリ上のデータページ（ダーティページ）は後でまとめてディスクへ書き出します。これにより「高速なシーケンシャル書き込み」と「クラッシュ時のデータ保全（Durability）」を両立しています。',
        },
        {
          type: 'figure',
          figureId: 'buffer-wal-arch',
          caption: '図5-1: メモリ上のダーティページ、シーケンシャルなWAL/Redo永続化、チェックポイントによる非同期フラッシュの流れ。',
        },
        {
          type: 'paragraph',
          text: 'ダーティページをまとめてディスクへ反映する処理が「チェックポイント（Checkpoint）」です。チェックポイントが頻繁すぎるとディスク書き込み負荷が跳ね上がり（I/Oスパイク）、逆に間隔が長すぎるとクラッシュ後のリカバリ時間（WAL再生量）が長くなります。',
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'チェックポイントのスパイクを抑える設定',
          body: 'PostgreSQLでは `max_wal_size` を十分に確保し、`checkpoint_completion_target = 0.9` にすることで書き込みを時間方向にならします。MySQL 8.4では `innodb_redo_log_capacity` をワークロードに合わせて確保し、急激なフラッシュ（sharp checkpoint）を防ぎます。',
        },
      ],
    },
    {
      id: 'replication-lag',
      heading: '3. 非同期レプリケーション遅延と読み取り分散の落とし穴',
      blocks: [
        {
          type: 'paragraph',
          text: '読み取りトラフィックが増えると、プライマリ（書き込み用）に加えて参照用のリードレプリカ（Read Replica）を増設するのが定番です。MySQLはBinlog、PostgreSQLはWALをレプリカへ転送して変更を再生します。',
        },
        {
          type: 'paragraph',
          text: 'ここで最も多い障害パターンが「非同期レプリケーション遅延（Replication Lag）」の見落としです。既定の非同期レプリケーションでは、プライマリがコミットを返した直後には、まだレプリカへ変更が届いていません。',
        },
        {
          type: 'paragraph',
          text: 'そのため、ユーザーがプロフィールを更新（プライマリへ書き込み）した直後に画面をリロード（レプリカから読み取り）すると、「更新したはずなのに古い値が表示される」という不整合（Read-Your-Writes違反）が起きます。さらに、プライマリ側で大量のバッチ更新やDDLを流すと、レプリカ遅延が数秒〜数分に膨らむこともあります。',
        },
        {
          type: 'callout',
          tone: 'warn',
          title: 'リードレプリカを使うときの設計ルール',
          body: '① 更新直後の自ユーザー参照や課金・在庫判定など強い整合性が必要な読み取りは必ずプライマリへ向ける。② レプリカには「数秒遅れても業務上問題ない参照（検索・分析・一覧・バッチ集計）」だけを逃がす。③ PostgreSQLでレプリカ上の長時間クエリがWAL適用と衝突するとキャンセルされることがあるため、`hot_standby_feedback` や `max_standby_streaming_delay` の挙動を理解しておく。',
        },
        {
          type: 'callout',
          tone: 'tip',
          title: '運用の最初の一歩：スロークエリと統計ビューを常時見る',
          body: 'チューニングは推測ではなく観測から始めます。PostgreSQLなら `pg_stat_statements` と `auto_explain`、MySQLなら `performance_schema`（`events_statements_summary_by_digest`）とスロークエリログを有効化し、「合計実行時間が最も大きいクエリ上位5件」から順にEXPLAINで原因を潰すのが最も費用対効果が高い方法です。',
        },
        {
          type: 'callout',
          tone: 'info',
          title: '次のステップ：大規模・20TB実務編へ',
          body: '第6〜9章（大規模・20TB実務編）では、ここまでの物理構造と運用基礎を前提に、メモリに乗り切らないマルチTB規模の階層化・容量削減・無停止運用・クラウドDB設計へ進みます。',
        },
      ],
    },
  ],
};
