import type { Chapter } from '@/types/domain';

export const ch1Storage: Chapter = {
  id: 'ch1-storage',
  number: 1,
  title: '物理構造の決定的な違い',
  subtitle: 'InnoDB クラスタ化インデックス vs PostgreSQL ヒープ＋TID',
  readingMinutes: 12,
  tags: ['ストレージ', 'ページ構造', 'クラスタ化インデックス', 'ヒープ', 'UUID'],
  sections: [
    {
      id: 'why-physical-layout-matters',
      heading: '1. なぜ「ディスク上の並び方」から学ぶのか',
      blocks: [
        {
          type: 'paragraph',
          text: 'SQLはどちらも標準的な構文で書けますが、数千万行を超えるテーブルになると、MySQL（InnoDB）とPostgreSQLでは「速い設計」と「壊れる設計」がはっきり分かれます。その原因の多くは、行データをディスクのページにどう格納しているかという物理構造の違いに集約されます。',
        },
        {
          type: 'paragraph',
          text: 'データベースは行を1件ずつディスクから読むのではなく、「ページ（ブロック）」と呼ばれる固定サイズの塊単位でメモリに読み込みます。InnoDBの既定ページサイズは16KB、PostgreSQLは8KBです。同じ1,000件を取得するクエリでも、1ページに固まっていれば1回のページ読み取りで済みますが、1,000ページに散らばっていれば最大1,000回のランダム読み取りが発生します。',
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'この教材の2本柱',
          body: 'MySQL（InnoDB）とPostgreSQLの挙動差は、①データ格納構造（クラスタ化インデックス vs ヒープ＋TID）と、②同時実行制御（Undoログ型MVCC vs タプル追記＋VACUUM）の2点から説明できます。第1章では①を、第3章では②を掘り下げます。',
        },
      ],
    },
    {
      id: 'clustered-vs-heap',
      heading: '2. クラスタ化インデックス vs ヒープ＋TID',
      blocks: [
        {
          type: 'paragraph',
          text: 'MySQLのInnoDBでは、テーブル本体がそのまま主キー（PRIMARY KEY）順のB+Treeになっています。これを「クラスタ化インデックス（Clustered Index）」と呼びます。リーフページに主キーだけでなく行の全カラムが直接格納されるため、主キー検索はB+Treeを1回たどるだけで行本体に到達します。',
        },
        {
          type: 'paragraph',
          text: '一方、PostgreSQLのテーブル本体は「ヒープ（Heap）」と呼ばれる順序を持たないページの集合です。新しい行は空き領域のあるページに書き込まれ、各行は物理位置である「TID（タプルID：(ページ番号, ページ内オフセット)）」で識別されます（PostgreSQLでは行の物理TIDを保持するシステム列が `CTID` です）。主キーであっても実体は通常のセカンダリインデックスと同じB-Treeであり、リーフには行本体ではなくCTIDが入ります。',
        },
        {
          type: 'figure',
          figureId: 'clustered-vs-heap',
          caption: '図1-1: InnoDBのクラスタ化インデックスとPostgreSQLのヒープ＋TID構造の対比。セカンダリインデックスからの参照経路が異なる。',
        },
        {
          type: 'compareTable',
          title: 'InnoDB と PostgreSQL の物理構造比較',
          rows: [
            {
              aspect: 'テーブル本体の格納方式',
              postgres: 'ヒープ（順序なしページの集合）',
              mysql: 'クラスタ化インデックス（主キー順のB+Tree）',
            },
            {
              aspect: '既定のページサイズ',
              postgres: '8 KB',
              mysql: '16 KB（innodb_page_size）',
            },
            {
              aspect: '主キー検索の経路',
              postgres: 'PKインデックス → CTID → ヒープページ参照',
              mysql: 'クラスタ化インデックスのリーフに行本体が直接存在',
            },
            {
              aspect: 'セカンダリインデックスのリーフ値',
              postgres: 'ヒープ上の物理位置（CTID）',
              mysql: '主キー値（PK値を使って再度クラスタ化B+Treeを引く）',
            },
            {
              aspect: '主キーを省略した場合',
              postgres: '主キーなしでヒープに格納可能（インデックスは作られない）',
              mysql: '最初のNOT NULL UNIQUE列、なければ内部6バイトROWIDを自動生成',
            },
          ],
        },
        {
          type: 'callout',
          tone: 'mysql',
          title: 'InnoDBで主キーを大きくしてはいけない理由',
          body: 'InnoDBでは、すべてのセカンダリインデックスのリーフに「主キー値」がコピーされます。主キーに36バイトのCHAR(36) UUIDを使うと、テーブルに5個セカンダリインデックスがある場合、すべてのインデックスが肥大化し、バッファプールに載るページ数が激減します。',
        },
        {
          type: 'callout',
          tone: 'pg',
          title: 'PostgreSQLのセカンダリインデックスとCTID',
          body: 'PostgreSQLのインデックスリーフは常に6バイトのCTIDを保持するため、主キーのサイズ自体は他インデックスの肥大に直結しません。ただし行のUPDATEでCTIDが変わると（非HOT更新）、関連するすべてのインデックス更新が必要になります（第3章で詳述）。',
        },
      ],
    },
    {
      id: 'secondary-index-lookup',
      heading: '3. セカンダリインデックスの引き方とコスト',
      blocks: [
        {
          type: 'paragraph',
          text: '「インデックスを貼ったのに遅い」という現象を理解するには、インデックスを引いた後の「本体引き戻し」のコストを見る必要があります。',
        },
        {
          type: 'paragraph',
          text: 'InnoDBでセカンダリインデックス（例: `idx_user_created(user_id, created_at)`）を使うと、まずセカンダリB+Treeから主キー値を取り出し、次にその主キー値でクラスタ化B+Treeをもう一度たどります（ダブルルックアップ）。PostgreSQLでは、インデックスから得たCTIDでヒープページの該当オフセットを直接読みます（Heap Fetch）。',
        },
        {
          type: 'code',
          language: 'sql',
          label: 'セカンダリインデックス経由の検索例',
          code: `-- セカンダリインデックス idx_orders_customer (customer_id) を利用
SELECT id, status, total_amount
FROM orders
WHERE customer_id = 4200;

-- InnoDB: idx_orders_customer → PK(id)取得 → クラスタ化インデックスを再度探索
-- PostgreSQL: idx_orders_customer → CTID取得 → ヒープページへ直接アクセス`,
        },
        {
          type: 'paragraph',
          text: 'どちらも該当行が数件なら一瞬ですが、該当行が数万件に及ぶと、本体ページのランダムアクセスが大量発生し、テーブル全件スキャン（Seq Scan / Full Table Scan）より遅くなります。そのためオプティマイザは、取得割合が高いと判断すると意図的にインデックスを使わず全件スキャンを選びます。',
        },
      ],
    },
    {
      id: 'uuidv4-page-split',
      heading: '4. UUIDv4主キーでページ分割と肥大が起きる理由',
      blocks: [
        {
          type: 'paragraph',
          text: '分散システムや予測不能なIDを求めて、主キーにランダムなUUIDv4を採用するケースはよくあります。しかし、高トラフィックなテーブルでUUIDv4を主キーにすると、特にInnoDBで深刻な書き込み劣化とディスク肥大が起きます。',
        },
        {
          type: 'paragraph',
          text: '連番（BIGINT AUTO_INCREMENT / IDENTITY）や時刻順ID（UUIDv7 / ULID）であれば、新しい行は常にB+Treeの右端の最新ページに追記されます。既存ページはほぼ満杯（約93%前後）に詰まり、メモリ上のホットなページも右端の数ページに集中します。',
        },
        {
          type: 'paragraph',
          text: 'ところがUUIDv4は値が完全にランダムなため、INSERTのたびに既存のランダムなリーフページの中央へ割り込みます。満杯のページに割り込むと「ページ分割（Page Split）」が発生し、1ページが2ページに割れて充填率が50%近くまで落ちます。さらに、ランダムなページを次々書き換えるためバッファプールのキャッシュ効率が崩れ、ディスクI/OとWAL/Redoログの書き込み量が跳ね上がります。',
        },
        {
          type: 'figure',
          figureId: 'uuid-page-split',
          caption: '図1-2: 連番/UUIDv7の右端追記と、UUIDv4のランダム挿入によるページ分割・断片化の対比。',
        },
        {
          type: 'callout',
          tone: 'tip',
          title: '実務での主キー設計の指針',
          body: '単一DBで完結するなら BIGINT の連番（AUTO_INCREMENT / GENERATED ALWAYS AS IDENTITY）が最も高速で省スペースです。外部公開IDや分散採番が必要なら、時刻プレフィックスを持つ UUIDv7（BINARY(16) または PostgreSQL の uuid 型）を使うとページ分割を大幅に抑えられます。',
        },
      ],
    },
  ],
};
