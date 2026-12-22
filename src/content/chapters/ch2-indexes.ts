import type { Chapter } from '@/types/domain';

export const ch2Indexes: Chapter = {
  id: 'ch2-indexes',
  number: 2,
  title: 'インデックス設計と実行計画の読み方',
  subtitle: 'B-Tree探索・複合インデックス・カバリング・ページネーション',
  readingMinutes: 14,
  tags: ['B-Tree', '複合インデックス', 'EXPLAIN', 'Index-Only Scan', 'Keyset'],
  sections: [
    {
      id: 'btree-mental-model',
      heading: '1. B-Treeインデックスはどう探索しているか',
      blocks: [
        {
          type: 'paragraph',
          text: 'MySQLでもPostgreSQLでも、既定のインデックス構造はB-Tree（厳密にはリーフ同士が双方向リンクされたB+Tree）です。数千万行のテーブルでも木の深さは3〜4階層に収まるため、ルートノードからリーフノードまで3〜4ページ読むだけで目的のキーに到達できます。',
        },
        {
          type: 'paragraph',
          text: '重要なのは、B-Treeは「ソート済みの辞書」だという点です。前方一致（`LIKE \'abc%\'`）や範囲検索（`BETWEEN`, `>`, `<`）、並び替え（`ORDER BY`）にはそのまま使えますが、後方一致（`LIKE \'%abc\'`）や列に加工を加えた条件（`DATE(created_at) = ...`）では辞書の並び順を使えず、インデックスが効かなくなります。',
        },
        {
          type: 'code',
          language: 'sql',
          label: 'インデックスが効かない条件と効く書き換え',
          code: `-- NG: 列に関数を適用するとB-Treeの順序を使えない
SELECT * FROM events WHERE DATE(created_at) = '2025-05-01';

-- OK: 列はそのままにして範囲条件で書く（SARGable）
SELECT * FROM events
WHERE created_at >= '2025-05-01 00:00:00'
  AND created_at <  '2025-05-02 00:00:00';`,
        },
      ],
    },
    {
      id: 'composite-index-order',
      heading: '2. 複合インデックスの左端一致と列の並べ方',
      blocks: [
        {
          type: 'paragraph',
          text: '複数カラムをまとめた複合インデックス `(tenant_id, status, created_at)` は、まず `tenant_id` 順、同じ値の中を `status` 順、さらに同じ値の中を `created_at` 順に並べた1つの辞書です。そのため、左端の列から順番に条件が指定されたときにだけ効率よく絞り込めます（左端一致の原則 / Leftmost Prefix）。',
        },
        {
          type: 'paragraph',
          text: '複合インデックスの列順を決める実務の基本ルールは「等価条件（`=`）を左に、範囲条件（`>`, `<`, `BETWEEN`）や `ORDER BY` の列を右に置く」ことです。範囲条件を左に置くと、その時点でソート順の連続性が切れるため、右側の列は絞り込みに使われても探索範囲が広くなったり、追加のソート（filesort / Sort）が発生したりします。',
        },
        {
          type: 'figure',
          figureId: 'composite-btree',
          caption: '図2-1: 複合インデックス (status, created_at) と (created_at, status) におけるリーフ上の探索範囲の違い。',
        },
        {
          type: 'scenarioLink',
          scenarioId: 'composite-index-order',
          title: '実測シナリオで確認：複合インデックスの列順',
          description: '範囲条件を先頭にした場合と等価条件を先頭にした場合で、読み取りページ数とソートコストがどう変わるかをEXPLAINで比較します。',
        },
        {
          type: 'callout',
          tone: 'warn',
          title: '「選択度が高い列を常に先頭」は半分誤解',
          body: '等価条件（`=`）同士なら選択度（カーディナリティ）が高い列を左に置くのが有利です。しかし「等価条件」と「範囲条件」が混ざる場合は、範囲条件の列がいくら高カーディナリティでも、等価条件の列を先に置いたほうがインデックス探索範囲が狭くなり、ORDER BY のソートも省略できます。',
        },
      ],
    },
    {
      id: 'covering-and-visibility-map',
      heading: '3. カバリングインデックスと Visibility Map',
      blocks: [
        {
          type: 'paragraph',
          text: 'クエリが必要とする全カラムがインデックスに含まれていると、テーブル本体（クラスタ化インデックスやヒープ）を見に行かずにインデックスだけで結果を返せます。これをカバリングインデックスと呼び、MySQLのEXPLAINでは `Using index`、PostgreSQLでは `Index Only Scan` と表示されます。',
        },
        {
          type: 'paragraph',
          text: 'ここでPostgreSQL特有の重要な仕組みが登場します。PostgreSQLのインデックスにはトランザクションの可視性情報（どのトランザクションから見えてよいか）が入っていません。そのため `Index Only Scan` であっても、通常はヒープを見に行って行が生きているか確認する必要があります。',
        },
        {
          type: 'paragraph',
          text: 'この確認を省略するのが「Visibility Map（VM）」です。VACUUMによって「このページ内の全行はすべてのトランザクションから可視（All-Visible）」とマークされたページであれば、ヒープ参照（Heap Fetches）をスキップできます。逆にVACUUMが追いついていないテーブルでは `Index Only Scan` でも `Heap Fetches` が膨らみ、期待ほど速くなりません。',
        },
        {
          type: 'compareTable',
          title: 'カバリングインデックスの実行計画と注意点',
          rows: [
            {
              aspect: 'EXPLAIN上の表示',
              postgres: 'Index Only Scan（Heap Fetches数を確認）',
              mysql: 'Extra: Using index',
            },
            {
              aspect: '本体アクセス回避の条件',
              postgres: '対象カラムがインデックスに含まれる ＋ Visibility MapがAll-Visible',
              mysql: '対象カラムがインデックス（＋暗黙に含まれるPK）に収まる',
            },
            {
              aspect: '非キー列の追加構文',
              postgres: 'CREATE INDEX ... ON t (a, b) INCLUDE (c)',
              mysql: 'INCLUDE構文なし（複合インデックス末尾に列を追加）',
            },
          ],
        },
        {
          type: 'scenarioLink',
          scenarioId: 'covering-index-only',
          title: '実測シナリオで確認：カバリングインデックス / Index-Only Scan',
          description: '本体参照を省くだけでバッファヒット数と実行時間がどれだけ落ちるかを両エンジンで比較します。',
        },
      ],
    },
    {
      id: 'offset-vs-keyset',
      heading: '4. OFFSETページネーションが壊れる理由とKeyset',
      blocks: [
        {
          type: 'paragraph',
          text: '一覧画面でよくある `ORDER BY created_at DESC LIMIT 20 OFFSET 100000` は、データが増えるにつれて線形に遅くなります。データベースは「100,000件目を直接ジャンプ」することができず、先頭から100,020件分のエントリを実際に読み捨ててから最後の20件を返すためです。',
        },
        {
          type: 'paragraph',
          text: 'さらにOFFSET方式には、ページ送りの最中に新着データが挿入されると前のページと同じ行が重複表示される問題もあります。大量データの一覧取得では、前ページの末尾キーをWHERE条件に渡す「Keysetページネーション（シーク法）」に切り替えます。',
        },
        {
          type: 'code',
          language: 'sql',
          label: 'OFFSET方式 vs Keyset方式',
          code: `-- 遅い: 先頭から100,000件を読み捨てる
SELECT id, created_at, title
FROM articles
ORDER BY created_at DESC, id DESC
LIMIT 20 OFFSET 100000;

-- 速い (PostgreSQL): 行値式（タプル比較）で (created_at DESC, id DESC) を直接シーク
SELECT id, created_at, title
FROM articles
WHERE (created_at, id) < ('2025-04-10 12:00:00', 84210)
ORDER BY created_at DESC, id DESC
LIMIT 20;

-- 速い (MySQL 8.4): DESC複合インデックスでレンジシークさせる展開形
SELECT id, created_at, title
FROM articles
WHERE created_at <= '2025-04-10 12:00:00'
  AND (created_at < '2025-04-10 12:00:00' OR id < 84210)
ORDER BY created_at DESC, id DESC
LIMIT 20;`,
        },
        {
          type: 'paragraph',
          text: 'なお、MySQL 8.4では降順（`DESC`）の複合インデックスに対して行値式（`(created_at, id) < (...)`）を使うとレンジシークにならず、インデックス全件スキャン＋フィルタへフォールバックします。そのためMySQLでは `created_at <= ... AND (created_at < ... OR id < ...)` のように展開して書く必要があります。',
        },
        {
          type: 'scenarioLink',
          scenarioId: 'pagination-offset-vs-keyset',
          title: '実測シナリオで確認：OFFSET vs Keysetページネーション',
          description: '深いページを取得したときの読み取り行数・実行時間の差を実測EXPLAINで確認します。',
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'EXPLAINを読むときの3つの確認ポイント',
          body: '① スキャン方式（Seq Scan / ALL になっていないか）、② 見積もり行数と実測行数のズレ（統計情報の陳腐化）、③ 読み取ったバッファ/ページ数（PostgreSQLの `BUFFERS` や MySQLの `EXPLAIN ANALYZE` の `actual rows`）。この3点を見るだけで大半の遅いクエリの原因を特定できます。',
        },
      ],
    },
  ],
};
