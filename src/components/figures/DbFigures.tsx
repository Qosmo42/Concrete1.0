import type { ReactNode } from 'react';

interface DbFigureProps {
  figureId: string;
  caption?: string;
}

const C = {
  l1: 'var(--fig-l1)',
  l2: 'var(--fig-l2)',
  l3: 'var(--fig-l3)',
  l1s: 'var(--fig-l1s, var(--border))',
  l2s: 'var(--fig-l2s, var(--border-strong))',
  l3s: 'var(--fig-l3s, var(--border-strong))',
  line: 'var(--fig-line, var(--border-strong))',
  t1: 'var(--fig-t1, var(--text))',
  t2: 'var(--fig-t2, var(--text-muted))',
  t3: 'var(--fig-t3, var(--text-muted))',
  pg: 'var(--pg)',
  pgSoft: 'var(--pg-soft)',
  mysql: 'var(--mysql)',
  mysqlSoft: 'var(--mysql-soft)',
  ok: 'var(--ok)',
  okSoft: 'var(--ok-soft)',
  warn: 'var(--warn)',
  warnSoft: 'var(--warn-soft)',
  danger: 'var(--danger)',
  dangerSoft: 'var(--danger-soft)',
} as const;

function ClusteredVsHeapSvg() {
  return (
    <svg
      viewBox="0 0 760 330"
      className="w-full h-auto block"
      role="img"
      aria-label="InnoDBクラスタ化インデックスとPostgreSQLヒープ＋TID構造の比較図"
    >
      <defs>
        <marker id="arr-cvh-m" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M 0 1 L 8 5 L 0 9 z" fill={C.mysql} />
        </marker>
        <marker id="arr-cvh-p" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M 0 1 L 8 5 L 0 9 z" fill={C.pg} />
        </marker>
        <marker id="arr-cvh-n" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M 0 1 L 8 5 L 0 9 z" fill={C.line} />
        </marker>
      </defs>

      {/* Left: MySQL InnoDB */}
      <rect x="12" y="12" width="358" height="306" rx="10" fill={C.l1} stroke={C.l1s} />
      <rect x="24" y="24" width="144" height="24" rx="5" fill={C.mysqlSoft} stroke={C.mysql} />
      <text x="96" y="40" textAnchor="middle" fontSize="11.5" fontWeight="700" fill={C.mysql}>
        MySQL (InnoDB)
      </text>
      <text x="178" y="40" fontSize="11.5" fontWeight="600" fill={C.t1}>
        クラスタ化インデックス (16KB)
      </text>

      {/* Secondary Index */}
      <rect x="30" y="64" width="142" height="96" rx="7" fill={C.l2} stroke={C.l2s} />
      <text x="101" y="83" textAnchor="middle" fontSize="11" fontWeight="700" fill={C.t1}>
        セカンダリ Index
      </text>
      <text x="101" y="99" textAnchor="middle" fontSize="9.5" fill={C.t2}>
        (user_id → PK値)
      </text>
      <rect x="40" y="109" width="122" height="20" rx="4" fill={C.l1} stroke={C.l1s} />
      <text x="101" y="123" textAnchor="middle" fontSize="10" fontFamily="monospace" fill={C.t1}>
        u=42 → PK: 105
      </text>
      <rect x="40" y="133" width="122" height="20" rx="4" fill={C.l1} stroke={C.l1s} />
      <text x="101" y="147" textAnchor="middle" fontSize="10" fontFamily="monospace" fill={C.t2}>
        u=43 → PK: 208
      </text>

      {/* Clustered B+Tree */}
      <rect x="206" y="64" width="150" height="210" rx="7" fill={C.l2} stroke={C.mysql} strokeWidth="1.3" />
      <text x="281" y="83" textAnchor="middle" fontSize="11" fontWeight="700" fill={C.mysql}>
        PK B+Tree (本体)
      </text>
      <rect x="241" y="94" width="80" height="24" rx="4" fill={C.l3} stroke={C.l3s} />
      <text x="281" y="110" textAnchor="middle" fontSize="10" fill={C.t1}>
        Root / Branch
      </text>
      <line x1="281" y1="118" x2="281" y2="140" stroke={C.line} strokeWidth="1.4" markerEnd="url(#arr-cvh-n)" />
      <rect x="216" y="144" width="130" height="54" rx="5" fill={C.mysqlSoft} stroke={C.mysql} />
      <text x="281" y="162" textAnchor="middle" fontSize="10" fontWeight="700" fill={C.t1}>
        Leaf: PK=105
      </text>
      <text x="281" y="177" textAnchor="middle" fontSize="9.5" fontFamily="monospace" fill={C.t2}>
        row: (u=42, amt=980,
      </text>
      <text x="281" y="190" textAnchor="middle" fontSize="9.5" fontFamily="monospace" fill={C.t2}>
        status='paid', ...)
      </text>
      <rect x="216" y="206" width="130" height="54" rx="5" fill={C.l1} stroke={C.l1s} />
      <text x="281" y="224" textAnchor="middle" fontSize="10" fontWeight="600" fill={C.t2}>
        Leaf: PK=208
      </text>
      <text x="281" y="237" textAnchor="middle" fontSize="8.5" fontFamily="monospace" fill={C.t3}>
        row: (u=43, amt=450,
      </text>
      <text x="281" y="250" textAnchor="middle" fontSize="8.5" fontFamily="monospace" fill={C.t3}>
        status='pending', ...)
      </text>

      {/* Double lookup arrow */}
      <path
        d="M 162 119 C 186 119, 186 106, 236 106"
        fill="none"
        stroke={C.mysql}
        strokeWidth="1.8"
        markerEnd="url(#arr-cvh-m)"
      />
      <text x="101" y="190" textAnchor="middle" fontSize="10" fontWeight="600" fill={C.mysql}>
        ① PK値を取得
      </text>
      <text x="101" y="206" textAnchor="middle" fontSize="10" fill={C.t2}>
        ② PK B+Treeを再探索
      </text>
      <text x="101" y="222" textAnchor="middle" fontSize="9.5" fill={C.t3}>
        (ダブルルックアップ)
      </text>
      <text x="191" y="302" textAnchor="middle" fontSize="10" fill={C.t2}>
        PK検索は1回で完了 / 全セカンダリにPK値が複製
      </text>

      {/* Right: PostgreSQL */}
      <rect x="390" y="12" width="358" height="306" rx="10" fill={C.l1} stroke={C.l1s} />
      <rect x="402" y="24" width="128" height="24" rx="5" fill={C.pgSoft} stroke={C.pg} />
      <text x="466" y="40" textAnchor="middle" fontSize="11.5" fontWeight="700" fill={C.pg}>
        PostgreSQL
      </text>
      <text x="540" y="40" fontSize="11.5" fontWeight="600" fill={C.t1}>
        ヒープ＋CTID (8KB)
      </text>

      {/* PG Indexes */}
      <rect x="408" y="64" width="142" height="96" rx="7" fill={C.l2} stroke={C.l2s} />
      <text x="479" y="83" textAnchor="middle" fontSize="11" fontWeight="700" fill={C.t1}>
        PK / セカンダリ Index
      </text>
      <text x="479" y="99" textAnchor="middle" fontSize="9.5" fill={C.t2}>
        (キー → 6B CTID)
      </text>
      <rect x="418" y="109" width="122" height="20" rx="4" fill={C.l1} stroke={C.l1s} />
      <text x="479" y="123" textAnchor="middle" fontSize="10" fontFamily="monospace" fill={C.t1}>
        u=42 → (pg12, #3)
      </text>
      <rect x="418" y="133" width="122" height="20" rx="4" fill={C.l1} stroke={C.l1s} />
      <text x="479" y="147" textAnchor="middle" fontSize="10" fontFamily="monospace" fill={C.t2}>
        u=43 → (pg04, #7)
      </text>

      {/* Heap Pages */}
      <rect x="584" y="64" width="150" height="210" rx="7" fill={C.l2} stroke={C.pg} strokeWidth="1.3" />
      <text x="659" y="83" textAnchor="middle" fontSize="11" fontWeight="700" fill={C.pg}>
        Heap (順序なし)
      </text>
      <rect x="594" y="96" width="130" height="72" rx="5" fill={C.l1} stroke={C.l1s} />
      <text x="659" y="112" textAnchor="middle" fontSize="10" fontWeight="600" fill={C.t2}>
        Page #04 (8KB)
      </text>
      <text x="659" y="130" textAnchor="middle" fontSize="9.5" fontFamily="monospace" fill={C.t3}>
        #7: id=208, u=43 ...
      </text>
      <text x="659" y="146" textAnchor="middle" fontSize="9.5" fontFamily="monospace" fill={C.t3}>
        #8: id=91, u=12 ...
      </text>

      <rect x="594" y="178" width="130" height="82" rx="5" fill={C.pgSoft} stroke={C.pg} />
      <text x="659" y="195" textAnchor="middle" fontSize="10" fontWeight="700" fill={C.t1}>
        Page #12 (8KB)
      </text>
      <text x="659" y="214" textAnchor="middle" fontSize="9.5" fontFamily="monospace" fill={C.t1}>
        #3: id=105, u=42,
      </text>
      <text x="659" y="229" textAnchor="middle" fontSize="8.5" fontFamily="monospace" fill={C.t2}>
        amt=980, status='paid'
      </text>
      <text x="659" y="246" textAnchor="middle" fontSize="9.5" fontFamily="monospace" fill={C.t3}>
        #4: id=310, u=88 ...
      </text>

      {/* Direct Heap Fetch arrow */}
      <path
        d="M 540 119 C 568 119, 558 214, 590 214"
        fill="none"
        stroke={C.pg}
        strokeWidth="1.8"
        markerEnd="url(#arr-cvh-p)"
      />
      <text x="479" y="190" textAnchor="middle" fontSize="10" fontWeight="600" fill={C.pg}>
        CTIDで物理位置を直接参照
      </text>
      <text x="479" y="206" textAnchor="middle" fontSize="10" fill={C.t2}>
        (Heap Fetch = 1ホップ)
      </text>
      <text x="479" y="222" textAnchor="middle" fontSize="9.5" fill={C.t3}>
        PKサイズに関わらず常に6B
      </text>
      <text x="569" y="302" textAnchor="middle" fontSize="10" fill={C.t2}>
        PKも通常Indexと同じ扱い / 更新でCTID移動あり
      </text>
    </svg>
  );
}

function UuidPageSplitSvg() {
  return (
    <svg
      viewBox="0 0 760 280"
      className="w-full h-auto block"
      role="img"
      aria-label="連番・UUIDv7の右端追記とUUIDv4のランダム挿入によるページ分割の対比"
    >
      <defs>
        <marker id="arr-ups-ok" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M 0 1 L 8 5 L 0 9 z" fill={C.ok} />
        </marker>
        <marker id="arr-ups-d" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M 0 1 L 8 5 L 0 9 z" fill={C.danger} />
        </marker>
      </defs>

      {/* Top: Sequential / UUIDv7 */}
      <rect x="12" y="12" width="736" height="118" rx="10" fill={C.l1} stroke={C.l1s} />
      <rect x="26" y="24" width="188" height="22" rx="5" fill={C.okSoft} stroke={C.ok} />
      <text x="120" y="39" textAnchor="middle" fontSize="11" fontWeight="700" fill={C.ok}>
        連番 BIGINT / UUIDv7 (単調増加)
      </text>
      <text x="228" y="39" fontSize="11" fill={C.t2}>
        常に右端ページへ追記 → 充填率 ~93%、ページ分割なし
      </text>

      {[
        { x: 26, label: 'Page 1', range: '1..100', fill: 108 },
        { x: 176, label: 'Page 2', range: '101..200', fill: 108 },
        { x: 326, label: 'Page 3', range: '201..300', fill: 108 },
        { x: 476, label: 'Page 4 (Hot)', range: '301..342', fill: 54, hot: true },
      ].map((p) => (
        <g key={p.label}>
          <rect
            x={p.x}
            y="58"
            width="132"
            height="56"
            rx="6"
            fill={C.l2}
            stroke={p.hot ? C.ok : C.l2s}
            strokeWidth={p.hot ? '1.6' : '1'}
          />
          <text x={p.x + 66} y="75" textAnchor="middle" fontSize="10.5" fontWeight="600" fill={C.t1}>
            {p.label}
          </text>
          <text x={p.x + 66} y="89" textAnchor="middle" fontSize="9.5" fontFamily="monospace" fill={C.t2}>
            {p.range}
          </text>
          <rect x={p.x + 12} y="97" width="108" height="9" rx="3" fill={C.l3} />
          <rect x={p.x + 12} y="97" width={p.fill} height="9" rx="3" fill={C.ok} />
        </g>
      ))}
      <path d="M 664 86 L 614 86" stroke={C.ok} strokeWidth="2" markerEnd="url(#arr-ups-ok)" />
      <text x="670" y="82" fontSize="10.5" fontWeight="700" fill={C.ok}>
        新規INSERT
      </text>
      <text x="670" y="96" fontSize="9.5" fill={C.t2}>
        id=343 → 右端へ
      </text>

      {/* Bottom: UUIDv4 */}
      <rect x="12" y="144" width="736" height="124" rx="10" fill={C.l1} stroke={C.l1s} />
      <rect x="26" y="156" width="188" height="22" rx="5" fill={C.dangerSoft} stroke={C.danger} />
      <text x="120" y="171" textAnchor="middle" fontSize="11" fontWeight="700" fill={C.danger}>
        ランダム UUIDv4 (順序なし)
      </text>
      <text x="228" y="171" fontSize="11" fill={C.t2}>
        満杯ページの中央へ割込み → ページ分割・充填率 ~50%・ランダムI/O増
      </text>

      {[
        { x: 26, label: 'Page A', range: '0f..3c', fill: 58 },
        { x: 176, label: 'Page B (分割!)', range: '3d..7a', fill: 108, split: true },
        { x: 344, label: 'Page B-1 (50%)', range: '3d..58', fill: 54, after: true },
        { x: 484, label: 'Page B-2 (50%)', range: '59..7a', fill: 54, after: true },
      ].map((p) => (
        <g key={p.label}>
          <rect
            x={p.x}
            y="196"
            width="126"
            height="56"
            rx="6"
            fill={p.split ? C.dangerSoft : C.l2}
            stroke={p.split ? C.danger : p.after ? C.warn : C.l2s}
            strokeWidth={p.split ? '1.6' : '1'}
          />
          <text x={p.x + 63} y="213" textAnchor="middle" fontSize="10.5" fontWeight="600" fill={C.t1}>
            {p.label}
          </text>
          <text x={p.x + 63} y="227" textAnchor="middle" fontSize="9.5" fontFamily="monospace" fill={C.t2}>
            {p.range}
          </text>
          <rect x={p.x + 9} y="235" width="108" height="9" rx="3" fill={C.l3} />
          <rect
            x={p.x + 9}
            y="235"
            width={p.fill}
            height="9"
            rx="3"
            fill={p.split ? C.danger : C.warn}
          />
        </g>
      ))}
      <path d="M 306 224 L 338 224" stroke={C.danger} strokeWidth="2" markerEnd="url(#arr-ups-d)" />
      <text x="630" y="214" fontSize="10.5" fontWeight="700" fill={C.danger}>
        空き領域が散在
      </text>
      <text x="630" y="230" fontSize="9.5" fill={C.t2}>
        ページ数 ~2倍
      </text>
      <text x="630" y="244" fontSize="9.5" fill={C.t2}>
        キャッシュ効率低下
      </text>
    </svg>
  );
}

function CompositeBtreeSvg() {
  return (
    <svg
      viewBox="0 0 760 284"
      className="w-full h-auto block"
      role="img"
      aria-label="複合インデックスの列順による探索範囲とソート発生の有無の比較"
    >
      {/* Query banner */}
      <rect x="12" y="10" width="736" height="34" rx="7" fill={C.l2} stroke={C.l2s} />
      <text x="380" y="31" textAnchor="middle" fontSize="11" fontFamily="monospace" fontWeight="600" fill={C.t1}>
        WHERE status = 'paid' AND created_at &gt;= '2025-04-01' ORDER BY created_at DESC LIMIT 50
      </text>

      {/* Good: (status, created_at) */}
      <rect x="12" y="56" width="736" height="104" rx="10" fill={C.l1} stroke={C.l1s} />
      <rect x="26" y="68" width="210" height="22" rx="5" fill={C.okSoft} stroke={C.ok} />
      <text x="131" y="83" textAnchor="middle" fontSize="11" fontWeight="700" fill={C.ok}>
        良い順: (status, created_at)
      </text>
      <text x="250" y="83" fontSize="11" fill={C.t2}>
        等価列を左 → 対象範囲が連続し、ソート不要で50件だけ読める
      </text>

      {[
        { x: 26, k: 'cancel', d: '04-01..04-30', hit: false },
        { x: 168, k: 'paid', d: '03-01..03-31', hit: false },
        { x: 310, k: 'paid', d: '04-01..04-15', hit: true },
        { x: 452, k: 'paid', d: '04-16..04-30', hit: true },
        { x: 594, k: 'pending', d: '04-01..04-30', hit: false },
      ].map((b) => (
        <g key={`${b.k}-${b.d}`}>
          <rect
            x={b.x}
            y="102"
            width="134"
            height="44"
            rx="6"
            fill={b.hit ? C.okSoft : C.l2}
            stroke={b.hit ? C.ok : C.l2s}
            strokeWidth={b.hit ? '1.8' : '1'}
          />
          <text x={b.x + 67} y="120" textAnchor="middle" fontSize="10.5" fontFamily="monospace" fontWeight="700" fill={b.hit ? C.ok : C.t2}>
            {b.k}
          </text>
          <text x={b.x + 67} y="136" textAnchor="middle" fontSize="9.5" fontFamily="monospace" fill={C.t2}>
            {b.d}
          </text>
        </g>
      ))}

      {/* Bad: (created_at, status) */}
      <rect x="12" y="170" width="736" height="104" rx="10" fill={C.l1} stroke={C.l1s} />
      <rect x="26" y="182" width="210" height="22" rx="5" fill={C.warnSoft} stroke={C.warn} />
      <text x="131" y="197" textAnchor="middle" fontSize="11" fontWeight="700" fill={C.warn}>
        非効率な順: (created_at, status)
      </text>
      <text x="250" y="197" fontSize="11" fill={C.t2}>
        範囲列が左 → 4月全体の全statusを走査して不要行を読み捨てる
      </text>

      {[
        { x: 26, k: '03-31', d: 'paid / cancel', hit: false },
        { x: 168, k: '04-01..07', d: 'cancel / paid / pend', hit: true },
        { x: 310, k: '04-08..15', d: 'cancel / paid / pend', hit: true },
        { x: 452, k: '04-16..23', d: 'cancel / paid / pend', hit: true },
        { x: 594, k: '04-24..30', d: 'cancel / paid / pend', hit: true },
      ].map((b) => (
        <g key={`${b.k}-${b.d}`}>
          <rect
            x={b.x}
            y="216"
            width="134"
            height="44"
            rx="6"
            fill={b.hit ? C.warnSoft : C.l2}
            stroke={b.hit ? C.warn : C.l2s}
            strokeWidth={b.hit ? '1.5' : '1'}
            strokeDasharray={b.hit ? '4 2' : undefined}
          />
          <text x={b.x + 67} y="234" textAnchor="middle" fontSize="10.5" fontFamily="monospace" fontWeight="700" fill={b.hit ? C.warn : C.t2}>
            {b.k}
          </text>
          <text x={b.x + 67} y="250" textAnchor="middle" fontSize="9" fontFamily="monospace" fill={C.t2}>
            {b.d}
          </text>
        </g>
      ))}
    </svg>
  );
}

function MvccUndoVsVacuumSvg() {
  return (
    <svg
      viewBox="0 0 760 300"
      className="w-full h-auto block"
      role="img"
      aria-label="InnoDBのUndoログ方式とPostgreSQLのタプル追記＋VACUUM方式の比較"
    >
      <defs>
        <marker id="arr-mvcc-m" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M 0 1 L 8 5 L 0 9 z" fill={C.mysql} />
        </marker>
        <marker id="arr-mvcc-p" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M 0 1 L 8 5 L 0 9 z" fill={C.pg} />
        </marker>
      </defs>

      {/* Left: InnoDB Undo */}
      <rect x="12" y="12" width="358" height="276" rx="10" fill={C.l1} stroke={C.l1s} />
      <rect x="24" y="24" width="144" height="24" rx="5" fill={C.mysqlSoft} stroke={C.mysql} />
      <text x="96" y="40" textAnchor="middle" fontSize="11.5" fontWeight="700" fill={C.mysql}>
        MySQL (InnoDB)
      </text>
      <text x="178" y="40" fontSize="11.5" fontWeight="600" fill={C.t1}>
        上書き ＋ Undoチェーン
      </text>

      <rect x="28" y="64" width="326" height="66" rx="7" fill={C.mysqlSoft} stroke={C.mysql} />
      <text x="42" y="83" fontSize="10.5" fontWeight="700" fill={C.mysql}>
        クラスタ化インデックス (最新版をインプレース上書き)
      </text>
      <text x="42" y="102" fontSize="10.5" fontFamily="monospace" fill={C.t1}>
        id=1 | price=300 | trx_id=203 | roll_ptr ──┐
      </text>
      <text x="42" y="118" fontSize="9.5" fill={C.t2}>
        最新Txは本体をそのまま読む
      </text>

      <path d="M 304 108 L 304 156" stroke={C.mysql} strokeWidth="1.8" markerEnd="url(#arr-mvcc-m)" />

      <rect x="28" y="160" width="326" height="84" rx="7" fill={C.l2} stroke={C.l2s} />
      <text x="42" y="178" fontSize="10.5" fontWeight="700" fill={C.t1}>
        Undo テーブルスペース (旧バージョンの差分履歴)
      </text>
      <rect x="42" y="188" width="136" height="42" rx="5" fill={C.l1} stroke={C.l1s} />
      <text x="110" y="206" textAnchor="middle" fontSize="10" fontFamily="monospace" fill={C.t1}>
        price=200
      </text>
      <text x="110" y="221" textAnchor="middle" fontSize="9" fill={C.t2}>
        trx_id=202
      </text>
      <path d="M 206 209 L 182 209" stroke={C.mysql} strokeWidth="1.5" markerEnd="url(#arr-mvcc-m)" />
      <rect x="206" y="188" width="136" height="42" rx="5" fill={C.l1} stroke={C.l1s} />
      <text x="274" y="206" textAnchor="middle" fontSize="10" fontFamily="monospace" fill={C.t2}>
        price=100
      </text>
      <text x="274" y="221" textAnchor="middle" fontSize="9" fill={C.t3}>
        trx_id=201 (古い参照用)
      </text>

      <text x="191" y="269" textAnchor="middle" fontSize="10" fill={C.t2}>
        不要Undoは Purge スレッドが非同期回収
      </text>

      {/* Right: PostgreSQL Tuple Append */}
      <rect x="390" y="12" width="358" height="276" rx="10" fill={C.l1} stroke={C.l1s} />
      <rect x="402" y="24" width="128" height="24" rx="5" fill={C.pgSoft} stroke={C.pg} />
      <text x="466" y="40" textAnchor="middle" fontSize="11.5" fontWeight="700" fill={C.pg}>
        PostgreSQL
      </text>
      <text x="540" y="40" fontSize="11.5" fontWeight="600" fill={C.t1}>
        タプル追記 ＋ VACUUM
      </text>

      <rect x="406" y="64" width="326" height="180" rx="7" fill={C.l2} stroke={C.pg} />
      <text x="420" y="83" fontSize="10.5" fontWeight="700" fill={C.pg}>
        Heap ページ内 (UPDATEのたびに新タプルを追記)
      </text>

      <rect x="420" y="94" width="298" height="36" rx="5" fill={C.dangerSoft} stroke={C.danger} strokeDasharray="4 2" />
      <text x="432" y="116" fontSize="9" fontFamily="monospace" fill={C.danger}>
        id=1 | price=100 | xmin=201 xmax=202
      </text>
      <text x="710" y="116" textAnchor="end" fontSize="9.5" fontWeight="700" fill={C.danger}>
        Dead Tuple
      </text>

      <rect x="420" y="138" width="298" height="36" rx="5" fill={C.warnSoft} stroke={C.warn} strokeDasharray="4 2" />
      <text x="432" y="160" fontSize="9" fontFamily="monospace" fill={C.warn}>
        id=1 | price=200 | xmin=202 xmax=203
      </text>
      <text x="710" y="160" textAnchor="end" fontSize="9.5" fontWeight="700" fill={C.warn}>
        Dead Tuple
      </text>

      <rect x="420" y="182" width="298" height="44" rx="5" fill={C.pgSoft} stroke={C.pg} strokeWidth="1.5" />
      <text x="432" y="201" fontSize="9" fontFamily="monospace" fontWeight="700" fill={C.t1}>
        id=1 | price=300 | xmin=203 xmax=0
      </text>
      <text x="432" y="217" fontSize="9.5" fill={C.pg}>
        Live Tuple (最新版) / 同一ページに空きがあればHOT更新
      </text>

      <text x="569" y="269" textAnchor="middle" fontSize="10" fill={C.t2}>
        Dead Tupleは autovacuum が再利用領域へ回収 (放置でBloat)
      </text>
    </svg>
  );
}

function PartitionPruningSvg() {
  return (
    <svg
      viewBox="0 0 760 250"
      className="w-full h-auto block"
      role="img"
      aria-label="レンジパーティションにおけるパーティションプルーニングの動作図"
    >
      <defs>
        <marker id="arr-pp-ok" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M 0 1 L 8 5 L 0 9 z" fill={C.ok} />
        </marker>
        <marker id="arr-pp-n" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M 0 1 L 8 5 L 0 9 z" fill={C.line} />
        </marker>
      </defs>

      <rect x="12" y="12" width="736" height="226" rx="10" fill={C.l1} stroke={C.l1s} />

      {/* Parent router */}
      <rect x="150" y="26" width="460" height="44" rx="8" fill={C.l2} stroke={C.l2s} />
      <text x="380" y="45" textAnchor="middle" fontSize="11.5" fontWeight="700" fill={C.t1}>
        親テーブル events_part (RANGE: created_at)
      </text>
      <text x="380" y="61" textAnchor="middle" fontSize="9.5" fontFamily="monospace" fill={C.ok}>
        WHERE created_at &gt;= '2025-04-01' AND created_at &lt; '2025-05-01'
      </text>

      {/* Lines to partitions */}
      <line x1="290" y1="70" x2="110" y2="122" stroke={C.line} strokeWidth="1.3" strokeDasharray="4 4" markerEnd="url(#arr-pp-n)" />
      <line x1="345" y1="70" x2="290" y2="122" stroke={C.line} strokeWidth="1.3" strokeDasharray="4 4" markerEnd="url(#arr-pp-n)" />
      <line x1="415" y1="70" x2="470" y2="122" stroke={C.ok} strokeWidth="2.2" markerEnd="url(#arr-pp-ok)" />
      <line x1="470" y1="70" x2="650" y2="122" stroke={C.line} strokeWidth="1.3" strokeDasharray="4 4" markerEnd="url(#arr-pp-n)" />

      {[
        { x: 32, name: 'p_2025_02', range: '2025-02', active: false },
        { x: 212, name: 'p_2025_03', range: '2025-03', active: false },
        { x: 392, name: 'p_2025_04', range: '2025-04', active: true },
        { x: 572, name: 'p_2025_05', range: '2025-05', active: false },
      ].map((p) => (
        <g key={p.name}>
          <rect
            x={p.x}
            y="128"
            width="156"
            height="68"
            rx="7"
            fill={p.active ? C.okSoft : C.l2}
            stroke={p.active ? C.ok : C.l2s}
            strokeWidth={p.active ? '2' : '1'}
            opacity={p.active ? 1 : 0.65}
          />
          <text x={p.x + 78} y="150" textAnchor="middle" fontSize="11" fontFamily="monospace" fontWeight="700" fill={p.active ? C.ok : C.t2}>
            {p.name}
          </text>
          <text x={p.x + 78} y="167" textAnchor="middle" fontSize="9.5" fill={C.t2}>
            {p.range} データ＋索引
          </text>
          <text x={p.x + 78} y="185" textAnchor="middle" fontSize="10" fontWeight="700" fill={p.active ? C.ok : C.t3}>
            {p.active ? 'SCAN 対象' : 'PRUNED (スキップ)'}
          </text>
        </g>
      ))}

      <text x="380" y="222" textAnchor="middle" fontSize="10.5" fill={C.t2}>
        パーティションキーを関数で加工 (date_trunc等) すると全4パーティションが走査対象になる
      </text>
    </svg>
  );
}

function BufferWalArchSvg() {
  return (
    <svg
      viewBox="0 0 760 280"
      className="w-full h-auto block"
      role="img"
      aria-label="バッファプール・共有バッファ、WAL/Redoログ、チェックポイントによるディスク永続化の全体図"
    >
      <defs>
        <marker id="arr-bw-ok" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M 0 1 L 8 5 L 0 9 z" fill={C.ok} />
        </marker>
        <marker id="arr-bw-w" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M 0 1 L 8 5 L 0 9 z" fill={C.warn} />
        </marker>
        <marker id="arr-bw-n" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M 0 1 L 8 5 L 0 9 z" fill={C.line} />
        </marker>
      </defs>

      {/* Memory zone */}
      <rect x="12" y="12" width="736" height="126" rx="10" fill={C.l1} stroke={C.l1s} />
      <text x="28" y="34" fontSize="11.5" fontWeight="700" fill={C.t1}>
        メモリ (RAM): 高速アクセス
      </text>

      {/* Client TX */}
      <rect x="28" y="50" width="136" height="68" rx="7" fill={C.l2} stroke={C.l2s} />
      <text x="96" y="76" textAnchor="middle" fontSize="11" fontWeight="700" fill={C.t1}>
        UPDATE / INSERT
      </text>
      <text x="96" y="94" textAnchor="middle" fontSize="10" fill={C.ok}>
        COMMIT 要求
      </text>

      {/* Buffer Pool / Shared Buffers */}
      <rect x="218" y="46" width="248" height="76" rx="7" fill={C.pgSoft} stroke={C.pg} />
      <text x="342" y="67" textAnchor="middle" fontSize="11" fontWeight="700" fill={C.pg}>
        Buffer Pool / shared_buffers
      </text>
      <text x="342" y="85" textAnchor="middle" fontSize="10" fill={C.t1}>
        データページをメモリ上で更新 (Dirty Page)
      </text>
      <text x="342" y="103" textAnchor="middle" fontSize="9.5" fill={C.t2}>
        PGは下層にOSページキャッシュを併用
      </text>

      {/* WAL / Redo Buffer */}
      <rect x="520" y="46" width="210" height="76" rx="7" fill={C.okSoft} stroke={C.ok} />
      <text x="625" y="67" textAnchor="middle" fontSize="11" fontWeight="700" fill={C.ok}>
        WAL / Redo Log Buffer
      </text>
      <text x="625" y="85" textAnchor="middle" fontSize="10" fill={C.t1}>
        変更差分レコードを追記
      </text>
      <text x="625" y="103" textAnchor="middle" fontSize="9.5" fill={C.t2}>
        コミット時に即時 fsync
      </text>

      <line x1="164" y1="84" x2="212" y2="84" stroke={C.line} strokeWidth="1.6" markerEnd="url(#arr-bw-n)" />
      <line x1="466" y1="84" x2="514" y2="84" stroke={C.ok} strokeWidth="1.6" markerEnd="url(#arr-bw-ok)" />

      {/* Disk zone */}
      <rect x="12" y="154" width="736" height="114" rx="10" fill={C.l1} stroke={C.l1s} />
      <text x="28" y="176" fontSize="11.5" fontWeight="700" fill={C.t1}>
        ディスク (NVMe / SSD): 永続化ストレージ
      </text>

      {/* Data files */}
      <rect x="218" y="188" width="248" height="64" rx="7" fill={C.l2} stroke={C.warn} />
      <text x="342" y="210" textAnchor="middle" fontSize="11" fontWeight="700" fill={C.t1}>
        データファイル (.ibd / base/*)
      </text>
      <text x="342" y="229" textAnchor="middle" fontSize="10" fill={C.warn}>
        チェックポイントでまとめて非同期書出し
      </text>

      {/* WAL / Redo files */}
      <rect x="520" y="188" width="210" height="64" rx="7" fill={C.l2} stroke={C.ok} />
      <text x="625" y="210" textAnchor="middle" fontSize="11" fontWeight="700" fill={C.t1}>
        WAL / Redo Log ファイル
      </text>
      <text x="625" y="229" textAnchor="middle" fontSize="10" fill={C.ok}>
        シーケンシャルI/O (クラッシュ復旧の正)
      </text>

      {/* Vertical flush arrows */}
      <line x1="342" y1="122" x2="342" y2="182" stroke={C.warn} strokeWidth="1.8" strokeDasharray="5 3" markerEnd="url(#arr-bw-w)" />
      <text x="352" y="150" fontSize="9.5" fontWeight="600" fill={C.warn}>
        Checkpoint (非同期)
      </text>

      <line x1="625" y1="122" x2="625" y2="182" stroke={C.ok} strokeWidth="2" markerEnd="url(#arr-bw-ok)" />
      <text x="615" y="150" textAnchor="end" fontSize="9.5" fontWeight="700" fill={C.ok}>
        同期 fsync (COMMIT確定)
      </text>

      {/* Recovery note */}
      <rect x="28" y="188" width="160" height="64" rx="7" fill={C.l2} stroke={C.l2s} />
      <text x="108" y="210" textAnchor="middle" fontSize="10.5" fontWeight="700" fill={C.t1}>
        クラッシュリカバリ
      </text>
      <text x="108" y="227" textAnchor="middle" fontSize="9.5" fill={C.t2}>
        最終Checkpoint以降の
      </text>
      <text x="108" y="241" textAnchor="middle" fontSize="9.5" fill={C.t2}>
        WAL / Redoを自動再生
      </text>
    </svg>
  );
}

function HotColdTieringSvg() {
  return (
    <svg
      viewBox="0 0 760 296"
      className="w-full h-auto block"
      role="img"
      aria-label="20TBデータベースにおけるHot層（RDBMS 2TB）とCold層（Parquet + OLAP 18TB）の階層化アーキテクチャ図"
    >
      <defs>
        <marker id="arr-hct-w" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M 0 1 L 8 5 L 0 9 z" fill={C.warn} />
        </marker>
        <marker id="arr-hct-m" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M 0 1 L 8 5 L 0 9 z" fill={C.mysql} />
        </marker>
      </defs>

      {/* Left: Hot OLTP Tier */}
      <rect x="12" y="12" width="278" height="272" rx="10" fill={C.l1} stroke={C.l1s} />
      <rect x="24" y="24" width="144" height="24" rx="5" fill={C.okSoft} stroke={C.ok} />
      <text x="96" y="40" textAnchor="middle" fontSize="11" fontWeight="700" fill={C.ok}>
        Hot 層: RDBMS (OLTP)
      </text>
      <text x="176" y="40" fontSize="10.5" fontWeight="600" fill={C.t1}>
        直近13ヶ月 (2.0 TB)
      </text>

      {/* RAM Working Set */}
      <rect x="24" y="58" width="254" height="78" rx="7" fill={C.pgSoft} stroke={C.pg} />
      <text x="151" y="76" textAnchor="middle" fontSize="10.5" fontWeight="700" fill={C.pg}>
        RAM 512 GB (Buffer Pool / shared_buffers)
      </text>
      <text x="151" y="94" textAnchor="middle" fontSize="9.5" fill={C.t1}>
        直近30〜60日のHotページがメモリ常駐
      </text>
      <text x="151" y="110" textAnchor="middle" fontSize="9.5" fontWeight="600" fill={C.ok}>
        キャッシュヒット率 &gt; 99.5% / 応答 &lt; 5ms
      </text>
      <text x="151" y="126" textAnchor="middle" fontSize="9" fill={C.t2}>
        ACID 更新・一意制約・即時照会を担当
      </text>

      {/* Hot SSD Partitions */}
      <rect x="24" y="148" width="254" height="88" rx="7" fill={C.l2} stroke={C.l2s} />
      <text x="151" y="167" textAnchor="middle" fontSize="10.5" fontWeight="700" fill={C.t1}>
        月次パーティション (NVMe / SSD)
      </text>
      {[
        { x: 34, label: 'p_2504', hot: false },
        { x: 115, label: '... (11ヶ月)', hot: false },
        { x: 196, label: 'p_2604', hot: true },
      ].map((p) => (
        <g key={p.label}>
          <rect
            x={p.x}
            y="177"
            width="72"
            height="26"
            rx="4"
            fill={p.hot ? C.okSoft : C.l1}
            stroke={p.hot ? C.ok : C.l1s}
          />
          <text
            x={p.x + 36}
            y="194"
            textAnchor="middle"
            fontSize="9.5"
            fontFamily="monospace"
            fontWeight={p.hot ? '700' : '500'}
            fill={p.hot ? C.ok : C.t2}
          >
            {p.label}
          </text>
        </g>
      ))}
      <text x="151" y="222" textAnchor="middle" fontSize="9.5" fill={C.t2}>
        tenants / billing_headers / 最新明細のみ保持
      </text>

      <text x="151" y="266" textAnchor="middle" fontSize="9.5" fill={C.t2}>
        過去18TBを切り離しメモリスラッシングを防止
      </text>

      {/* Center: Lifecycle Pipeline */}
      <line x1="290" y1="148" x2="313" y2="148" stroke={C.warn} strokeWidth="2" markerEnd="url(#arr-hct-w)" />

      <rect x="318" y="76" width="124" height="144" rx="8" fill={C.warnSoft} stroke={C.warn} strokeWidth="1.4" />
      <text x="380" y="96" textAnchor="middle" fontSize="10.5" fontWeight="700" fill={C.warn}>
        月次退避パイプライン
      </text>
      <text x="380" y="116" textAnchor="middle" fontSize="9.5" fontFamily="monospace" fill={C.t1}>
        1. DETACH/EXCHANGE
      </text>
      <text x="380" y="134" textAnchor="middle" fontSize="9.5" fill={C.t1}>
        2. Parquet 圧縮出力
      </text>
      <text x="380" y="152" textAnchor="middle" fontSize="9.5" fill={C.t1}>
        3. 件数・SUM 検算
      </text>
      <text x="380" y="170" textAnchor="middle" fontSize="9.5" fill={C.t1}>
        4. 台帳ステータス更新
      </text>
      <text x="380" y="188" textAnchor="middle" fontSize="9.5" fontFamily="monospace" fill={C.t1}>
        5. 旧テーブル DROP
      </text>
      <text x="380" y="207" textAnchor="middle" fontSize="9" fontWeight="600" fill={C.ok}>
        (Dead Tuple ゼロ)
      </text>

      <line x1="442" y1="148" x2="465" y2="148" stroke={C.mysql} strokeWidth="2" markerEnd="url(#arr-hct-m)" />

      {/* Right: Cold Analytical Tier */}
      <rect x="470" y="12" width="278" height="272" rx="10" fill={C.l1} stroke={C.l1s} />
      <rect x="482" y="24" width="152" height="24" rx="5" fill={C.mysqlSoft} stroke={C.mysql} />
      <text x="558" y="40" textAnchor="middle" fontSize="11" fontWeight="700" fill={C.mysql}>
        Cold 層: Parquet + OLAP
      </text>
      <text x="642" y="40" fontSize="10.5" fontWeight="600" fill={C.t1}>
        18 TB → 約 3 TB
      </text>

      {/* Object Storage */}
      <rect x="482" y="58" width="254" height="78" rx="7" fill={C.l2} stroke={C.mysql} />
      <text x="609" y="76" textAnchor="middle" fontSize="10.5" fontWeight="700" fill={C.mysql}>
        S3 / GCS (Apache Parquet + ZSTD)
      </text>
      <text x="609" y="94" textAnchor="middle" fontSize="9.5" fontFamily="monospace" fill={C.t1}>
        year=2023/month=04/part-*.parquet
      </text>
      <text x="609" y="110" textAnchor="middle" fontSize="9.5" fill={C.t2}>
        B-Tree索引ゼロ ＋ 列辞書 / RLE エンコード
      </text>
      <text x="609" y="126" textAnchor="middle" fontSize="9.5" fontWeight="600" fill={C.ok}>
        サイズ 約1/6・保存単価はSSDの約1/8
      </text>

      {/* Columnar OLAP Engine */}
      <rect x="482" y="148" width="254" height="88" rx="7" fill={C.mysqlSoft} stroke={C.mysql} />
      <text x="609" y="168" textAnchor="middle" fontSize="10.5" fontWeight="700" fill={C.t1}>
        BigQuery / Athena / DuckDB / ClickHouse
      </text>
      <text x="609" y="187" textAnchor="middle" fontSize="9.5" fill={C.t1}>
        必要な列 (tenant_id, amount) だけ抽出読取
      </text>
      <text x="609" y="205" textAnchor="middle" fontSize="9.5" fill={C.t2}>
        並列スキャンで数年分の集計を数秒〜数十秒処理
      </text>
      <text x="609" y="223" textAnchor="middle" fontSize="9.5" fontWeight="600" fill={C.mysql}>
        本番 RDBMS の CPU / IOPS 消費は完全にゼロ
      </text>

      <text x="609" y="266" textAnchor="middle" fontSize="9.5" fill={C.t2}>
        長期監査・経年分析をOLTPトランザクションから分離
      </text>
    </svg>
  );
}

function BrinVsBtreeSvg() {
  return (
    <svg
      viewBox="0 0 760 292"
      className="w-full h-auto block"
      role="img"
      aria-label="50億行の時系列テーブルにおけるB-Treeインデックス（約107GB）とPostgreSQL BRINインデックス（約30MB）の構造比較図"
    >
      {/* Top: Standard B-Tree */}
      <rect x="12" y="12" width="736" height="126" rx="10" fill={C.l1} stroke={C.l1s} />
      <rect x="26" y="24" width="204" height="22" rx="5" fill={C.warnSoft} stroke={C.warn} />
      <text x="128" y="39" textAnchor="middle" fontSize="11" fontWeight="700" fill={C.warn}>
        通常の B-Tree Index (created_at)
      </text>
      <text x="242" y="39" fontSize="11" fill={C.t2}>
        50億行すべての (値, CTID) を保持 → インデックス単体で 約 107 GB
      </text>

      <rect x="190" y="54" width="190" height="22" rx="4" fill={C.l3} stroke={C.l3s} />
      <text x="285" y="69" textAnchor="middle" fontSize="10" fontWeight="600" fill={C.t1}>
        Root / Branch (数万ページ)
      </text>

      {[
        { x: 26, title: 'Leaf #1', body: '04-01 00:00 → (0,1)' },
        { x: 158, title: 'Leaf #2', body: '04-01 00:01 → (0,9)' },
        { x: 290, title: '... (約1,390万枚)', body: '全50億行のポインタ群' },
        { x: 422, title: 'Leaf #13.9M', body: '04-30 23:59 → (9M,4)' },
      ].map((leaf) => (
        <g key={leaf.title}>
          <rect x={leaf.x} y="84" width="124" height="42" rx="5" fill={C.l2} stroke={C.l2s} />
          <text x={leaf.x + 62} y="101" textAnchor="middle" fontSize="10" fontWeight="700" fill={C.t1}>
            {leaf.title}
          </text>
          <text x={leaf.x + 62} y="117" textAnchor="middle" fontSize="9" fontFamily="monospace" fill={C.t2}>
            {leaf.body}
          </text>
        </g>
      ))}

      <rect x="562" y="54" width="172" height="72" rx="7" fill={C.warnSoft} stroke={C.warn} />
      <text x="648" y="74" textAnchor="middle" fontSize="11" fontWeight="700" fill={C.warn}>
        容量: 約 107 GB
      </text>
      <text x="648" y="92" textAnchor="middle" fontSize="9.5" fill={C.t1}>
        shared_buffers を大量圧迫
      </text>
      <text x="648" y="109" textAnchor="middle" fontSize="9.5" fill={C.t2}>
        INSERT ごとにリーフ更新＋WAL
      </text>

      {/* Bottom: PostgreSQL BRIN */}
      <rect x="12" y="150" width="736" height="130" rx="10" fill={C.l1} stroke={C.l1s} />
      <rect x="26" y="162" width="236" height="22" rx="5" fill={C.okSoft} stroke={C.ok} />
      <text x="144" y="177" textAnchor="middle" fontSize="11" fontWeight="700" fill={C.ok}>
        PostgreSQL BRIN (pages_per_range=128)
      </text>
      <text x="274" y="177" fontSize="11" fill={C.t2}>
        連続128ページ (1MB区間) ごとの最小・最大値のみ記録 → 約 30 MB
      </text>

      {[
        {
          x: 26,
          title: 'Range #0 (pg 0..127)',
          minmax: 'min: 04-01 / max: 04-09',
          status: '対象外 → 1MB丸ごとSKIP',
          hit: false,
        },
        {
          x: 202,
          title: 'Range #1 (pg 128..255)',
          minmax: 'min: 04-10 / max: 04-18',
          status: '一致 → この1MBのみ走査',
          hit: true,
        },
        {
          x: 378,
          title: 'Range #2 (pg 256..383)',
          minmax: 'min: 04-19 / max: 04-27',
          status: '対象外 → 1MB丸ごとSKIP',
          hit: false,
        },
      ].map((r) => (
        <g key={r.title}>
          <rect
            x={r.x}
            y="196"
            width="166"
            height="70"
            rx="6"
            fill={r.hit ? C.okSoft : C.l2}
            stroke={r.hit ? C.ok : C.l2s}
            strokeWidth={r.hit ? '1.8' : '1'}
            opacity={r.hit ? 1 : 0.72}
          />
          <text x={r.x + 83} y="215" textAnchor="middle" fontSize="10" fontWeight="700" fill={r.hit ? C.ok : C.t1}>
            {r.title}
          </text>
          <text x={r.x + 83} y="233" textAnchor="middle" fontSize="9.5" fontFamily="monospace" fill={C.t1}>
            {r.minmax}
          </text>
          <text x={r.x + 83} y="252" textAnchor="middle" fontSize="9.5" fontWeight="600" fill={r.hit ? C.ok : C.t3}>
            {r.status}
          </text>
        </g>
      ))}

      <rect x="562" y="196" width="172" height="70" rx="7" fill={C.okSoft} stroke={C.ok} />
      <text x="648" y="215" textAnchor="middle" fontSize="11" fontWeight="700" fill={C.ok}>
        容量: 約 30 MB (1/3,500)
      </text>
      <text x="648" y="233" textAnchor="middle" fontSize="9.5" fill={C.t1}>
        メモリに100%常駐・更新極小
      </text>
      <text x="648" y="251" textAnchor="middle" fontSize="9.5" fill={C.t2}>
        物理格納順の相関 (&gt;0.95) が前提
      </text>
    </svg>
  );
}

function PartitionDropVsDeleteSvg() {
  return (
    <svg
      viewBox="0 0 760 296"
      className="w-full h-auto block"
      role="img"
      aria-label="3億行の大量DELETEとパーティション切り離し（DETACH / DROP PARTITION）の運用負荷比較図"
    >
      <defs>
        <marker id="arr-pdd-d" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M 0 1 L 8 5 L 0 9 z" fill={C.danger} />
        </marker>
        <marker id="arr-pdd-ok" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M 0 1 L 8 5 L 0 9 z" fill={C.ok} />
        </marker>
      </defs>

      {/* Left: Massive DELETE */}
      <rect x="12" y="12" width="358" height="272" rx="10" fill={C.l1} stroke={C.l1s} />
      <rect x="24" y="24" width="176" height="24" rx="5" fill={C.dangerSoft} stroke={C.danger} />
      <text x="112" y="40" textAnchor="middle" fontSize="11" fontWeight="700" fill={C.danger}>
        禁忌: 大量 DELETE (3億行)
      </text>
      <text x="210" y="40" fontSize="10.5" fontWeight="600" fill={C.t1}>
        行単位のトランザクション更新
      </text>

      <rect x="28" y="62" width="326" height="54" rx="7" fill={C.dangerSoft} stroke={C.danger} />
      <text x="191" y="82" textAnchor="middle" fontSize="10" fontFamily="monospace" fontWeight="700" fill={C.danger}>
        DELETE FROM events WHERE created_at &lt; &apos;2025-01-01&apos;
      </text>
      <text x="191" y="101" textAnchor="middle" fontSize="9.5" fill={C.t1}>
        3億行を走査して行ロック保持 → オンライン更新が詰まる
      </text>

      <line x1="191" y1="116" x2="191" y2="130" stroke={C.danger} strokeWidth="1.8" markerEnd="url(#arr-pdd-d)" />

      <rect x="28" y="134" width="326" height="56" rx="7" fill={C.l2} stroke={C.warn} />
      <text x="191" y="154" textAnchor="middle" fontSize="10" fontWeight="700" fill={C.warn}>
        Undoログ爆発 / 3億個の Dead Tuple ＋ WAL 60GB超
      </text>
      <text x="191" y="173" textAnchor="middle" fontSize="9.5" fill={C.t2}>
        レプリカが3億行の削除再生に追われ数時間の遅延発生
      </text>

      <line x1="191" y1="190" x2="191" y2="204" stroke={C.danger} strokeWidth="1.8" markerEnd="url(#arr-pdd-d)" />

      <rect x="28" y="208" width="326" height="58" rx="7" fill={C.l2} stroke={C.danger} strokeDasharray="4 2" />
      <text x="191" y="229" textAnchor="middle" fontSize="10" fontWeight="700" fill={C.danger}>
        OS上のディスク空き容量は 0 GB 回復 (内部断片化のみ)
      </text>
      <text x="191" y="248" textAnchor="middle" fontSize="9.5" fill={C.t2}>
        直後の巨大 autovacuum / Purge が数日間 I/O 帯域を圧迫
      </text>

      {/* Right: Partition Detach / Drop */}
      <rect x="390" y="12" width="358" height="272" rx="10" fill={C.l1} stroke={C.l1s} />
      <rect x="402" y="24" width="196" height="24" rx="5" fill={C.okSoft} stroke={C.ok} />
      <text x="500" y="40" textAnchor="middle" fontSize="11" fontWeight="700" fill={C.ok}>
        定石: パーティション切り離し
      </text>
      <text x="608" y="40" fontSize="10.5" fontWeight="600" fill={C.t1}>
        ファイル単位の即時解放
      </text>

      <rect x="406" y="62" width="326" height="54" rx="7" fill={C.okSoft} stroke={C.ok} />
      <text x="569" y="81" textAnchor="middle" fontSize="9.5" fontFamily="monospace" fontWeight="700" fill={C.ok}>
        PG: DETACH PARTITION events_202412 CONCURRENTLY
      </text>
      <text x="569" y="100" textAnchor="middle" fontSize="9.5" fontFamily="monospace" fontWeight="700" fill={C.t1}>
        MySQL: ALTER TABLE events DROP PARTITION p_202412
      </text>

      <line x1="569" y1="116" x2="569" y2="130" stroke={C.ok} strokeWidth="1.8" markerEnd="url(#arr-pdd-ok)" />

      <rect x="406" y="134" width="326" height="56" rx="7" fill={C.l2} stroke={C.ok} />
      <text x="569" y="154" textAnchor="middle" fontSize="10" fontWeight="700" fill={C.t1}>
        カタログ更新＋個別ファイル削除 (OS unlink) のみ
      </text>
      <text x="569" y="173" textAnchor="middle" fontSize="9.5" fill={C.t2}>
        Undo / Dead Tuple ゼロ・WAL 数KB・レプリカ遅延ゼロ
      </text>

      <line x1="569" y1="190" x2="569" y2="204" stroke={C.ok} strokeWidth="1.8" markerEnd="url(#arr-pdd-ok)" />

      <rect x="406" y="208" width="326" height="58" rx="7" fill={C.okSoft} stroke={C.ok} />
      <text x="569" y="229" textAnchor="middle" fontSize="10" fontWeight="700" fill={C.ok}>
        数百GBのストレージ領域が即座にOSへ100%返却
      </text>
      <text x="569" y="248" textAnchor="middle" fontSize="9.5" fill={C.t1}>
        所要時間: 数十ミリ秒〜数秒 (本番トラフィック無停止)
      </text>
    </svg>
  );
}

function CloudStorageArchSvg() {
  return (
    <svg
      viewBox="0 0 760 306"
      className="w-full h-auto block"
      role="img"
      aria-label="ディスク直結型（RDS / Cloud SQL）と分散ログストレージ型（Aurora / AlloyDB）のI/Oおよびレプリケーション構造比較図"
    >
      <defs>
        <marker id="arr-csa-w" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M 0 1 L 8 5 L 0 9 z" fill={C.warn} />
        </marker>
        <marker id="arr-csa-ok" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M 0 1 L 8 5 L 0 9 z" fill={C.ok} />
        </marker>
        <marker id="arr-csa-m" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M 0 1 L 8 5 L 0 9 z" fill={C.mysql} />
        </marker>
      </defs>

      {/* Left: Block-Attached Managed DB */}
      <rect x="12" y="12" width="358" height="282" rx="10" fill={C.l1} stroke={C.l1s} />
      <rect x="24" y="24" width="214" height="24" rx="5" fill={C.warnSoft} stroke={C.warn} />
      <text x="131" y="40" textAnchor="middle" fontSize="11" fontWeight="700" fill={C.warn}>
        ディスク直結型 (RDS / Cloud SQL)
      </text>
      <text x="248" y="40" fontSize="10.5" fontWeight="600" fill={C.t1}>
        ページ＋ログ二重書出
      </text>

      <rect x="28" y="60" width="150" height="58" rx="7" fill={C.l2} stroke={C.l2s} />
      <text x="103" y="82" textAnchor="middle" fontSize="10.5" fontWeight="700" fill={C.t1}>
        Primary Compute
      </text>
      <text x="103" y="100" textAnchor="middle" fontSize="9.5" fill={C.t2}>
        Dirty Page + WAL 生成
      </text>

      <rect x="204" y="60" width="150" height="58" rx="7" fill={C.l2} stroke={C.l2s} />
      <text x="279" y="82" textAnchor="middle" fontSize="10.5" fontWeight="700" fill={C.t1}>
        Read Replica
      </text>
      <text x="279" y="100" textAnchor="middle" fontSize="9.5" fill={C.t2}>
        WAL/Binlog 全量再実行
      </text>

      <line x1="178" y1="89" x2="199" y2="89" stroke={C.warn} strokeWidth="1.6" markerEnd="url(#arr-csa-w)" />

      {/* Heavy vertical page+log flushes */}
      <line x1="103" y1="118" x2="103" y2="173" stroke={C.warn} strokeWidth="2.4" markerEnd="url(#arr-csa-w)" />
      <text x="111" y="142" fontSize="8.8" fontWeight="600" fill={C.warn}>
        Doublewrite / FPW
      </text>
      <text x="111" y="156" fontSize="8.8" fill={C.t2}>
        + 8KB/16KB Page書出
      </text>

      <line x1="279" y1="118" x2="279" y2="173" stroke={C.warn} strokeWidth="2" markerEnd="url(#arr-csa-w)" />
      <text x="287" y="149" fontSize="8.8" fill={C.t2}>
        100%書込I/O再現
      </text>

      <rect x="28" y="178" width="150" height="72" rx="7" fill={C.warnSoft} stroke={C.warn} />
      <text x="103" y="198" textAnchor="middle" fontSize="10" fontWeight="700" fill={C.t1}>
        専有 EBS / PD (20TB)
      </text>
      <text x="103" y="216" textAnchor="middle" fontSize="9" fill={C.warn}>
        Multi-AZ ブロック同期複製
      </text>
      <text x="103" y="233" textAnchor="middle" fontSize="9" fill={C.t2}>
        MB/s・IOPS 上限に注意
      </text>

      <rect x="204" y="178" width="150" height="72" rx="7" fill={C.l2} stroke={C.l2s} />
      <text x="279" y="198" textAnchor="middle" fontSize="10" fontWeight="700" fill={C.t1}>
        別 EBS / PD (20TB)
      </text>
      <text x="279" y="216" textAnchor="middle" fontSize="9" fill={C.t2}>
        独立した20TBボリューム
      </text>
      <text x="279" y="233" textAnchor="middle" fontSize="9" fill={C.t3}>
        増設にデータ復元時間
      </text>

      <text x="191" y="276" textAnchor="middle" fontSize="9.5" fill={C.t2}>
        書き込み増幅大 / 検証用20TB複製にスナップショット復元が必要
      </text>

      {/* Right: Log-Structured Shared Cloud Storage */}
      <rect x="390" y="12" width="358" height="282" rx="10" fill={C.l1} stroke={C.l1s} />
      <rect x="402" y="24" width="228" height="24" rx="5" fill={C.okSoft} stroke={C.ok} />
      <text x="516" y="40" textAnchor="middle" fontSize="11" fontWeight="700" fill={C.ok}>
        分散ログ型 (Aurora / AlloyDB)
      </text>
      <text x="640" y="40" fontSize="10.5" fontWeight="600" fill={C.t1}>
        WAL差分のみ転送
      </text>

      <rect x="406" y="60" width="150" height="58" rx="7" fill={C.pgSoft} stroke={C.pg} />
      <text x="481" y="82" textAnchor="middle" fontSize="10.5" fontWeight="700" fill={C.pg}>
        Writer Compute
      </text>
      <text x="481" y="100" textAnchor="middle" fontSize="9.5" fill={C.t1}>
        データページ書出し不要
      </text>

      <rect x="582" y="60" width="150" height="58" rx="7" fill={C.mysqlSoft} stroke={C.mysql} />
      <text x="657" y="82" textAnchor="middle" fontSize="10.5" fontWeight="700" fill={C.mysql}>
        Reader Compute 群
      </text>
      <text x="657" y="100" textAnchor="middle" fontSize="9.5" fill={C.t1}>
        書込再生ゼロ (遅延~20ms)
      </text>

      <line x1="556" y1="89" x2="577" y2="89" stroke={C.mysql} strokeWidth="1.6" markerEnd="url(#arr-csa-m)" />

      {/* Slim log stream down, cache-miss page read up */}
      <line x1="481" y1="118" x2="481" y2="173" stroke={C.ok} strokeWidth="2.2" markerEnd="url(#arr-csa-ok)" />
      <text x="489" y="142" fontSize="8.8" fontWeight="700" fill={C.ok}>
        WAL/Redo差分のみ
      </text>
      <text x="489" y="156" fontSize="8.8" fill={C.t2}>
        (Doublewrite/FPW消滅)
      </text>

      <line x1="657" y1="176" x2="657" y2="123" stroke={C.mysql} strokeWidth="1.6" strokeDasharray="4 2" markerEnd="url(#arr-csa-m)" />
      <text x="664" y="149" fontSize="8.8" fill={C.t2}>
        ミス時NW読取
      </text>

      <rect x="406" y="178" width="326" height="72" rx="7" fill={C.okSoft} stroke={C.ok} />
      <text x="569" y="198" textAnchor="middle" fontSize="10.5" fontWeight="700" fill={C.ok}>
        3 AZ × 6コピー共有分散ストレージ (20TB)
      </text>
      <text x="569" y="216" textAnchor="middle" fontSize="9.5" fill={C.t1}>
        4/6 Quorum 書込・ストレージ側でログからページを非同期合成
      </text>
      <text x="569" y="233" textAnchor="middle" fontSize="9.5" fill={C.t2}>
        Reader即時増設・20TB Fast Clone (Copy-on-Write) が数分で完了
      </text>

      <text x="569" y="276" textAnchor="middle" fontSize="9.5" fill={C.t2}>
        書込帯域 1/5 以下 / キャッシュミス時のNW読取遅延とI/O課金に注意
      </text>
    </svg>
  );
}

const FIGURE_MAP: Record<string, () => ReactNode> = {
  'clustered-vs-heap': () => <ClusteredVsHeapSvg />,
  'uuid-page-split': () => <UuidPageSplitSvg />,
  'composite-btree': () => <CompositeBtreeSvg />,
  'mvcc-undo-vs-vacuum': () => <MvccUndoVsVacuumSvg />,
  'partition-pruning': () => <PartitionPruningSvg />,
  'buffer-wal-arch': () => <BufferWalArchSvg />,
  'hot-cold-tiering': () => <HotColdTieringSvg />,
  'brin-vs-btree': () => <BrinVsBtreeSvg />,
  'partition-drop-vs-delete': () => <PartitionDropVsDeleteSvg />,
  'cloud-storage-arch': () => <CloudStorageArchSvg />,
};

export function DbFigure({ figureId, caption }: DbFigureProps) {
  const renderDiagram = FIGURE_MAP[figureId];

  return (
    <figure className="my-6 rounded-xl border border-border bg-surface p-3 sm:p-4">
      <div className="overflow-x-auto">
        {renderDiagram ? (
          renderDiagram()
        ) : (
          <div className="py-8 text-center text-sm text-text-muted">
            図が見つかりません: {figureId}
          </div>
        )}
      </div>
      {caption && (
        <figcaption className="mt-3 text-xs leading-relaxed text-text-muted">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}
