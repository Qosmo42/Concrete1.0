import type { Chapter } from '@/types/domain';

export const ch3Mvcc: Chapter = {
  id: 'ch3-mvcc',
  number: 3,
  title: 'MVCC・肥大化・ロックとデッドロック',
  subtitle: 'Undoログ vs タプル追記＋VACUUM、テーブル肥大とロックの正体',
  readingMinutes: 14,
  tags: ['MVCC', 'Undoログ', 'VACUUM', 'HOT更新', 'ギャップロック', 'デッドロック'],
  sections: [
    {
      id: 'what-is-mvcc',
      heading: '1. なぜ読み取りと書き込みがぶつからないのか（MVCC）',
      blocks: [
        {
          type: 'paragraph',
          text: 'オンラインサービスでは、あるトランザクションが商品を更新している最中にも、別のユーザーは同じ商品一覧を参照します。もし参照のたびにロック待ちが起きると、データベースはすぐ詰まります。これを防ぐ仕組みがMVCC（Multi-Version Concurrency Control：多版同時実行制御）です。',
        },
        {
          type: 'paragraph',
          text: 'MVCCではデータの過去バージョンを保持し、各トランザクションに「開始時点のスナップショット」を見せます。これにより「読み取りが書き込みをブロックしない」「書き込みが読み取りをブロックしない」状態を作れます。ただし、過去バージョンをどこに保存するかで、InnoDBとPostgreSQLの実装は真っ二つに分かれます。',
        },
      ],
    },
    {
      id: 'undo-vs-tuple-append',
      heading: '2. InnoDB Undoログ vs PostgreSQL タプル追記＋VACUUM',
      blocks: [
        {
          type: 'paragraph',
          text: 'InnoDBは「上書き＋Undoログ」方式をとります。行をUPDATEすると、テーブル本体（クラスタ化インデックス）の行をその場で新しい値に上書きし、古い差分を別の領域（Undoテーブルスペース）に退避します。古いスナップショットを持つ参照トランザクションは、行のロールバックポインタをたどってUndoログから過去バージョンを復元します。',
        },
        {
          type: 'paragraph',
          text: 'PostgreSQLは「タプル追記（Append-Only）」方式をとります。行をUPDATEしても古い行は上書きせず、同じテーブルのヒープ内に「新しい行（新タプル）」を丸ごと追記します。古い行には削除トランザクションID（`xmax`）が刻まれ、どのトランザクションからも見えなくなった時点で不要領域である「デッドタプル（Dead Tuple）」となります。',
        },
        {
          type: 'figure',
          figureId: 'mvcc-undo-vs-vacuum',
          caption: '図3-1: InnoDBのインプレース更新＋Undoチェーンと、PostgreSQLの新タプル追記＋デッドタプル（VACUUM回収）の対比。',
        },
        {
          type: 'compareTable',
          title: 'InnoDB と PostgreSQL のMVCC実装比較',
          rows: [
            {
              aspect: 'UPDATE時の本体挙動',
              postgres: '新タプルをヒープに追記（旧タプルはxmaxをセットして残留）',
              mysql: 'クラスタ化インデックス上を直接上書きし、旧値をUndoログへ退避',
            },
            {
              aspect: '不要バージョンの回収',
              postgres: 'autovacuum がヒープとインデックスからデッドタプルを回収',
              mysql: 'Purgeスレッドが不要なUndoログと削除マーク行を非同期回収',
            },
            {
              aspect: 'ROLLBACKのコスト',
              postgres: 'ほぼO(1)（トランザクション状態をAbortにするだけ）',
              mysql: '変更量に比例（Undoログを逆順に適用して元に戻す）',
            },
            {
              aspect: '長時間トランザクションの影響',
              postgres: 'xminが固定されVACUUMがデッドタプルを回収できずテーブルが肥大',
              mysql: 'History List Lengthが増大しUndo肥大＋参照時の復元コスト増',
            },
          ],
        },
      ],
    },
    {
      id: 'bloat-and-hot-update',
      heading: '3. 大量UPDATEによるテーブル肥大（Bloat）とHOT更新',
      blocks: [
        {
          type: 'paragraph',
          text: 'PostgreSQLの追記方式では、同じ行を何度もUPDATEするワークロード（ジョブキュー、カウンター、セッション管理など）でデッドタプルが急速に溜まります。autovacuumの回収が追いつかないと、実データ量は変わっていないのにテーブルやインデックスのファイルサイズだけが数倍に膨らむ「テーブル肥大（Bloat）」が起きます。',
        },
        {
          type: 'paragraph',
          text: 'テーブルが肥大すると、同じ件数を読むためにより多くのページをスキャンする必要が生じ、共有バッファのヒット率も悪化します。PostgreSQLにはこの負荷を劇的に軽減する「HOT（Heap-Only Tuple）更新」という最適化があります。',
        },
        {
          type: 'callout',
          tone: 'pg',
          title: 'HOT更新が発動する2つの条件',
          body: '① UPDATEする列がどのインデックスにも含まれていないこと、② 同じヒープページ内に新タプルを置ける空き領域があること。この2つを満たすとインデックスの書き換えが一切不要になり、ページ内ポインタの張り替えだけで完了します。更新が多いテーブルでは `fillfactor = 70〜85` を設定してページに意図的に余白を残すとHOT率を上げられます。',
        },
        {
          type: 'scenarioLink',
          scenarioId: 'mvcc-update-bloat',
          title: '実測シナリオで確認：大量UPDATEとテーブル肥大・VACUUM',
          description: '繰り返しUPDATEした直後のスキャンページ数増加と、VACUUM実行後の変化を実測データで確認します。',
        },
        {
          type: 'callout',
          tone: 'warn',
          title: '通常のVACUUMではOSにディスク容量が戻らない',
          body: '通常の `VACUUM` はデッドタプルを「PostgreSQL内部で再利用可能な空き領域」に戻すだけで、ファイルサイズ自体は原則縮小しません（末尾の連続空きページのみ切り詰め）。極端に肥大化したテーブルのディスク容量をOSへ返却するには、`pg_repack` のようなオンライン再構築ツールを使います（`VACUUM FULL` はテーブル全体ロックを取るため本番では避けます）。',
        },
      ],
    },
    {
      id: 'locks-gap-deadlock',
      heading: '4. 行ロック・ギャップロック・デッドロックの回避策',
      blocks: [
        {
          type: 'paragraph',
          text: '同じ行を複数トランザクションが同時に更新しようとすると、後から来たトランザクションは行ロック待ちになります。ここまでは両エンジン共通ですが、既定の分離レベルとロック範囲には大きな違いがあります。',
        },
        {
          type: 'paragraph',
          text: 'MySQL（InnoDB）の既定分離レベルは `REPEATABLE READ` であり、ファントムリードを防ぐために「行そのもの」だけでなく「行と行の隙間（ギャップ）」にもロックをかけるネクストキーロック／ギャップロックを使います。これにより、存在しないキーに対する `SELECT ... FOR UPDATE` や範囲UPDATEで、無関係に見える別キーのINSERTがブロックされたり、意図しないデッドロックが起きたりします。',
        },
        {
          type: 'paragraph',
          text: '一方、PostgreSQLの既定分離レベルは `READ COMMITTED` であり、ギャップロックを持ちません。そのためギャップ由来のデッドロックは起きにくい代わりに、同じクエリをトランザクション内で2回実行したときに他トランザクションのコミット結果が見えたり、`REPEATABLE READ` で競合更新が起きたときに `could not serialize access due to concurrent update` エラーでリトライが必要になったりします。',
        },
        {
          type: 'code',
          language: 'sql',
          label: 'デッドロックの典型例と回避（ロック取得順の統一）',
          code: `-- デッドロックが起きるパターン
-- Tx A: UPDATE accounts SET balance = balance - 100 WHERE id = 1; (次に id = 2 を更新)
-- Tx B: UPDATE accounts SET balance = balance - 100 WHERE id = 2; (次に id = 1 を更新)

-- 回避策: 常に主キー昇順でロックを取得する
BEGIN;
SELECT id FROM accounts WHERE id IN (1, 2) ORDER BY id ASC FOR UPDATE;
UPDATE accounts SET balance = balance - 100 WHERE id = 1;
UPDATE accounts SET balance = balance + 100 WHERE id = 2;
COMMIT;`,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'デッドロックとロック待ちを減らす4つの鉄則',
          body: '① 複数行を更新するときは必ず一定の順序（主キー昇順など）でロックを取る。② トランザクション内に外部API呼び出しや重い処理を入れず、ロック保持時間を最短にする。③ インデックスのない列でUPDATEすると全行ロック（MySQLでは全ギャップロック）に波及するため必ずインデックスを使う。④ InnoDBでギャップロック競合が問題なら `READ COMMITTED` への変更を検討する。',
        },
      ],
    },
  ],
};
