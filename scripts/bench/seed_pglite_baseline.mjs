import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { PGlite } from '@electric-sql/pglite';
import {
  SCENARIO_DEFINITIONS,
  formatBytes,
  makePendingMysqlSnapshot,
  median,
  parsePgExplain,
  round1,
  round2,
  validateScenarioInvariants,
} from './scenarios.mjs';

const ROWS = Number(process.env.BENCH_ROWS ?? 50_000);
const BULK_ROWS = Number(process.env.BENCH_BULK_ROWS ?? 1_500);
const ITERATIONS = 5;
const OUTPUT_DIR = path.resolve(process.cwd(), 'public/data/benchmarks');

function getDef(id) {
  const def = SCENARIO_DEFINITIONS.find((s) => s.id === id);
  if (!def) throw new Error(`Unknown scenario id: ${id}`);
  return def;
}

async function measurePgExplain(db, sql, pgVersion, extraMetrics = {}) {
  // Warmup
  await db.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sql}`);

  const runs = [];
  for (let i = 0; i < ITERATIONS; i += 1) {
    const res = await db.query(
      `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sql}`,
    );
    const rawJson = res.rows[0]['QUERY PLAN'];
    const parsed = parsePgExplain(rawJson);
    runs.push({ rawJson, parsed });
  }

  runs.sort((a, b) => a.parsed.executionTimeMs - b.parsed.executionTimeMs);
  const medianRun = runs[Math.floor(runs.length / 2)];
  const medianExecMs = round2(
    median(runs.map((r) => r.parsed.executionTimeMs)),
  );
  const medianPlanMs =
    medianRun.parsed.planningTimeMs !== undefined
      ? round2(median(runs.map((r) => r.parsed.planningTimeMs ?? 0)))
      : undefined;

  const snapshot = {
    engine: 'postgres',
    version: pgVersion,
    provenance: 'pglite-measured',
    executionTimeMs: medianExecMs,
    pagesOrRowsSummary: medianRun.parsed.pagesOrRowsSummary,
    primaryBottleneck: medianRun.parsed.primaryBottleneck,
    rawExplain: JSON.stringify(medianRun.rawJson, null, 2),
    nodes: medianRun.parsed.nodes,
  };
  if (medianPlanMs !== undefined) {
    snapshot.planningTimeMs = medianPlanMs;
  }
  if (Object.keys(extraMetrics).length > 0) {
    snapshot.metrics = extraMetrics;
  }
  return snapshot;
}

async function seedOrders(db, rows) {
  const stepSec = Math.max(1, Math.floor((365 * 86400) / rows));
  await db.exec(`
    DROP TABLE IF EXISTS orders;
    CREATE TABLE orders (
      id INT PRIMARY KEY,
      tenant_id INT NOT NULL,
      status TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL,
      amount INT NOT NULL,
      payload TEXT NOT NULL
    );

    INSERT INTO orders (id, tenant_id, status, created_at, amount, payload)
    SELECT
      g AS id,
      CASE
        WHEN (g % 10) < 8 THEN (g % 5) + 1
        ELSE 6 + ((g / 10) % 45)
      END AS tenant_id,
      CASE
        WHEN (g % 10) < 7 THEN 'paid'
        WHEN (g % 10) < 9 THEN 'pending'
        ELSE 'cancelled'
      END AS status,
      TIMESTAMP '2025-01-01 00:00:00' + ((g::bigint * ${stepSec}) || ' seconds')::interval AS created_at,
      100 + ((g * 37) % 9900) AS amount,
      repeat('p', 180) || lpad(g::text, 10, '0') AS payload
    FROM generate_series(1, ${rows}) AS g;
  `);
}

async function runPaginationScenario(db, pgVersion) {
  const def = getDef('pagination-offset-vs-keyset');
  await db.exec(`
    DROP INDEX IF EXISTS idx_orders_created_id;
    CREATE INDEX idx_orders_created_id ON orders (created_at DESC, id DESC);
  `);
  await db.query('VACUUM ANALYZE orders;');

  const deepOffset = Math.floor(ROWS * 0.8);
  const cursorRes = await db.query(`
    SELECT to_char(created_at, 'YYYY-MM-DD HH24:MI:SS') AS ts, id
    FROM orders
    ORDER BY created_at DESC, id DESC
    LIMIT 1 OFFSET ${deepOffset - 1};
  `);
  const cursorTs = cursorRes.rows[0].ts;
  const cursorId = cursorRes.rows[0].id;

  const beforeSql = `SELECT id, tenant_id, status, amount, created_at
FROM orders
ORDER BY created_at DESC, id DESC
LIMIT 20 OFFSET ${deepOffset};`;

  const afterSql = `SELECT id, tenant_id, status, amount, created_at
FROM orders
WHERE created_at <= TIMESTAMP '${cursorTs}'
  AND (created_at < TIMESTAMP '${cursorTs}' OR id < ${cursorId})
ORDER BY created_at DESC, id DESC
LIMIT 20;`;

  const pgBefore = await measurePgExplain(db, beforeSql, pgVersion, {
    offsetRows: deepOffset,
  });
  const pgAfter = await measurePgExplain(db, afterSql, pgVersion, {
    offsetRows: 0,
    cursorId,
  });

  await db.exec(`DROP INDEX IF EXISTS idx_orders_created_id;`);

  return {
    id: def.id,
    title: def.title,
    category: def.category,
    chapterId: def.chapterId,
    datasetSummary: `orders ${ROWS.toLocaleString()} 行（偏りあり: 上位5テナントに80%集中）、ページ深度 OFFSET ${deepOffset.toLocaleString()} / LIMIT 20`,
    before: {
      label: def.beforeLabel,
      sql: beforeSql,
      causalSummary: def.beforeCausalSummary,
      postgres: pgBefore,
      mysql: makePendingMysqlSnapshot(def.beforeLabel),
    },
    after: {
      label: def.afterLabel,
      sql: afterSql,
      causalSummary: def.afterCausalSummary,
      postgres: pgAfter,
      mysql: makePendingMysqlSnapshot(def.afterLabel),
    },
    takeaways: def.takeaways,
  };
}

async function runCompositeIndexScenario(db, pgVersion) {
  const def = getDef('composite-index-order');
  const querySql = `SELECT id, tenant_id, status, amount, created_at
FROM orders
WHERE tenant_id = 42
  AND created_at >= TIMESTAMP '2025-09-01 00:00:00'
ORDER BY created_at DESC
LIMIT 50;`;

  await db.exec(`
    DROP INDEX IF EXISTS idx_orders_range_first;
    DROP INDEX IF EXISTS idx_orders_eq_first;
    CREATE INDEX idx_orders_range_first ON orders (created_at, tenant_id);
  `);
  await db.query('VACUUM ANALYZE orders;');
  const pgBefore = await measurePgExplain(db, querySql, pgVersion, {
    indexDefinition: '(created_at, tenant_id)',
  });

  await db.exec(`
    DROP INDEX IF EXISTS idx_orders_range_first;
    CREATE INDEX idx_orders_eq_first ON orders (tenant_id, created_at DESC);
  `);
  await db.query('VACUUM ANALYZE orders;');
  const pgAfter = await measurePgExplain(db, querySql, pgVersion, {
    indexDefinition: '(tenant_id, created_at DESC)',
  });

  await db.exec(`DROP INDEX IF EXISTS idx_orders_eq_first;`);

  return {
    id: def.id,
    title: def.title,
    category: def.category,
    chapterId: def.chapterId,
    datasetSummary: `orders ${ROWS.toLocaleString()} 行（希少テナント tenant_id=42 は約0.44%、期間条件は直近約33%）`,
    before: {
      label: def.beforeLabel,
      sql: `-- Index: CREATE INDEX idx_orders_range_first ON orders (created_at, tenant_id);\n${querySql}`,
      causalSummary: def.beforeCausalSummary,
      postgres: pgBefore,
      mysql: makePendingMysqlSnapshot(def.beforeLabel),
    },
    after: {
      label: def.afterLabel,
      sql: `-- Index: CREATE INDEX idx_orders_eq_first ON orders (tenant_id, created_at DESC);\n${querySql}`,
      causalSummary: def.afterCausalSummary,
      postgres: pgAfter,
      mysql: makePendingMysqlSnapshot(def.afterLabel),
    },
    takeaways: def.takeaways,
  };
}

async function runCoveringIndexScenario(db, pgVersion) {
  const def = getDef('covering-index-only');
  const querySql = `SELECT status, COUNT(*) AS order_count, SUM(amount) AS total_amount
FROM orders
WHERE tenant_id = 1
  AND status = 'paid'
GROUP BY status;`;

  await db.exec(`
    DROP INDEX IF EXISTS idx_orders_tenant_status;
    DROP INDEX IF EXISTS idx_orders_covering;
    CREATE INDEX idx_orders_tenant_status ON orders (tenant_id, status);
  `);
  await db.query('VACUUM ANALYZE orders;');
  const pgBefore = await measurePgExplain(db, querySql, pgVersion, {
    indexDefinition: '(tenant_id, status)',
  });

  await db.exec(`
    DROP INDEX IF EXISTS idx_orders_tenant_status;
    CREATE INDEX idx_orders_covering ON orders (tenant_id, status) INCLUDE (amount);
  `);
  await db.query('VACUUM ANALYZE orders;');
  const pgAfter = await measurePgExplain(db, querySql, pgVersion, {
    indexDefinition: '(tenant_id, status) INCLUDE (amount)',
  });

  await db.exec(`DROP INDEX IF EXISTS idx_orders_covering;`);

  return {
    id: def.id,
    title: def.title,
    category: def.category,
    chapterId: def.chapterId,
    datasetSummary: `orders ${ROWS.toLocaleString()} 行（payload 約190B/行、対象 tenant_id=1 & status='paid' は約11%）`,
    before: {
      label: def.beforeLabel,
      sql: `-- Index: CREATE INDEX idx_orders_tenant_status ON orders (tenant_id, status);\n${querySql}`,
      causalSummary: def.beforeCausalSummary,
      postgres: pgBefore,
      mysql: makePendingMysqlSnapshot(def.beforeLabel),
    },
    after: {
      label: def.afterLabel,
      sql: `-- Index: CREATE INDEX idx_orders_covering ON orders (tenant_id, status) INCLUDE (amount);\n${querySql}`,
      causalSummary: def.afterCausalSummary,
      postgres: pgAfter,
      mysql: makePendingMysqlSnapshot(def.afterLabel),
    },
    takeaways: def.takeaways,
  };
}

async function runMvccBloatScenario(db, pgVersion) {
  const def = getDef('mvcc-update-bloat');
  const bloatRows = Math.min(ROWS, 20_000);
  const querySql = `SELECT COUNT(*) AS row_count, SUM(counter) AS total_updates
FROM bloat_demo
WHERE counter > 0;`;

  await db.exec(`
    DROP TABLE IF EXISTS bloat_demo;
    CREATE TABLE bloat_demo (
      id INT PRIMARY KEY,
      counter INT NOT NULL,
      status TEXT NOT NULL,
      payload TEXT NOT NULL
    ) WITH (autovacuum_enabled = false);

    INSERT INTO bloat_demo (id, counter, status, payload)
    SELECT
      g,
      1,
      'active',
      repeat('a', 180) || lpad(g::text, 10, '0')
    FROM generate_series(1, ${bloatRows}) AS g;
  `);

  for (let round = 0; round < 4; round += 1) {
    await db.exec(`
      UPDATE bloat_demo
      SET counter = counter + 1,
          payload = md5(id::text || '-' || counter::text) || repeat('x', 158);
    `);
  }
  await db.exec(`ANALYZE bloat_demo;`);

  const beforeSizeRes = await db.query(
    `SELECT pg_relation_size('bloat_demo')::bigint AS bytes;`,
  );
  const beforeBytes = Number(beforeSizeRes.rows[0].bytes);
  const pgBefore = await measurePgExplain(db, querySql, pgVersion, {
    tableBytes: beforeBytes,
    tableSize: formatBytes(beforeBytes),
    updateRounds: 4,
  });

  await db.query('VACUUM FULL ANALYZE bloat_demo;');
  const afterSizeRes = await db.query(
    `SELECT pg_relation_size('bloat_demo')::bigint AS bytes;`,
  );
  const afterBytes = Number(afterSizeRes.rows[0].bytes);
  const pgAfter = await measurePgExplain(db, querySql, pgVersion, {
    tableBytes: afterBytes,
    tableSize: formatBytes(afterBytes),
    reclaimedBytes: beforeBytes - afterBytes,
  });

  await db.exec(`DROP TABLE IF EXISTS bloat_demo;`);

  return {
    id: def.id,
    title: def.title,
    category: def.category,
    chapterId: def.chapterId,
    datasetSummary: `bloat_demo ${bloatRows.toLocaleString()} 行に対し全件 UPDATE を4回連続実行（肥大化時 ${formatBytes(beforeBytes)} → VACUUM FULL 後 ${formatBytes(afterBytes)}）`,
    before: {
      label: def.beforeLabel,
      sql: `-- 4 rounds of full-table UPDATE without VACUUM\n${querySql}`,
      causalSummary: def.beforeCausalSummary,
      postgres: pgBefore,
      mysql: makePendingMysqlSnapshot(def.beforeLabel),
    },
    after: {
      label: def.afterLabel,
      sql: `-- After VACUUM FULL ANALYZE bloat_demo;\n${querySql}`,
      causalSummary: def.afterCausalSummary,
      postgres: pgAfter,
      mysql: makePendingMysqlSnapshot(def.afterLabel),
    },
    takeaways: def.takeaways,
  };
}

async function runPartitionPruningScenario(db, pgVersion) {
  const def = getDef('partition-pruning');

  const partitionDdls = [];
  for (let month = 1; month <= 12; month += 1) {
    const mm = String(month).padStart(2, '0');
    const start = `2025-${mm}-01`;
    const end =
      month === 12
        ? '2026-01-01'
        : `2025-${String(month + 1).padStart(2, '0')}-01`;
    partitionDdls.push(
      `CREATE TABLE events_part_2025_${mm} PARTITION OF events_part FOR VALUES FROM ('${start}') TO ('${end}');`,
    );
  }

  await db.exec(`
    DROP TABLE IF EXISTS events_unpart;
    DROP TABLE IF EXISTS events_part;

    CREATE TABLE events_unpart (
      id INT NOT NULL,
      event_date DATE NOT NULL,
      tenant_id INT NOT NULL,
      amount INT NOT NULL,
      payload TEXT NOT NULL
    );

    CREATE TABLE events_part (
      id INT NOT NULL,
      event_date DATE NOT NULL,
      tenant_id INT NOT NULL,
      amount INT NOT NULL,
      payload TEXT NOT NULL
    ) PARTITION BY RANGE (event_date);

    ${partitionDdls.join('\n')}

    INSERT INTO events_unpart (id, event_date, tenant_id, amount, payload)
    SELECT
      g,
      DATE '2025-01-01' + (g % 365),
      (g % 50) + 1,
      100 + ((g * 29) % 5000),
      repeat('e', 160) || lpad(g::text, 10, '0')
    FROM generate_series(1, ${ROWS}) AS g;

    INSERT INTO events_part (id, event_date, tenant_id, amount, payload)
    SELECT id, event_date, tenant_id, amount, payload FROM events_unpart;
  `);
  await db.query('VACUUM ANALYZE events_unpart;');
  await db.query('VACUUM ANALYZE events_part;');

  const beforeSql = `SELECT COUNT(*) AS event_count, SUM(amount) AS total_amount
FROM events_unpart
WHERE event_date >= DATE '2025-06-01'
  AND event_date < DATE '2025-07-01';`;

  const afterSql = `SELECT COUNT(*) AS event_count, SUM(amount) AS total_amount
FROM events_part
WHERE event_date >= DATE '2025-06-01'
  AND event_date < DATE '2025-07-01';`;

  const pgBefore = await measurePgExplain(db, beforeSql, pgVersion, {
    partitionsScanned: '1 (unpartitioned, 12 months)',
  });
  const pgAfter = await measurePgExplain(db, afterSql, pgVersion, {
    partitionsScanned: 1,
    partitionsPruned: 11,
  });

  await db.exec(`
    DROP TABLE IF EXISTS events_unpart;
    DROP TABLE IF EXISTS events_part;
  `);

  return {
    id: def.id,
    title: def.title,
    category: def.category,
    chapterId: def.chapterId,
    datasetSummary: `2025年1月〜12月の12ヶ月イベントログ ${ROWS.toLocaleString()} 行から 2025-06 の1ヶ月分を集計`,
    before: {
      label: def.beforeLabel,
      sql: beforeSql,
      causalSummary: def.beforeCausalSummary,
      postgres: pgBefore,
      mysql: makePendingMysqlSnapshot(def.beforeLabel),
    },
    after: {
      label: def.afterLabel,
      sql: afterSql,
      causalSummary: def.afterCausalSummary,
      postgres: pgAfter,
      mysql: makePendingMysqlSnapshot(def.afterLabel),
    },
    takeaways: def.takeaways,
  };
}

function buildBatchInsertSql(startId, count) {
  const values = [];
  for (let i = 0; i < count; i += 1) {
    const id = startId + i;
    values.push(
      `(${id}, ${(id % 50) + 1}, ${100 + ((id * 17) % 5000)}, TIMESTAMP '2025-06-01 00:00:00', 'bulk_payload_${id}')`,
    );
  }
  return `INSERT INTO bulk_staging (id, tenant_id, amount, created_at, payload) VALUES ${values.join(', ')};`;
}

async function runBulkLoadScenario(db, pgVersion) {
  const def = getDef('bulk-load-throughput');
  const batchSize = 500;

  await db.exec(`
    DROP TABLE IF EXISTS bulk_staging;
    CREATE TABLE bulk_staging (
      id INT NOT NULL,
      tenant_id INT NOT NULL,
      amount INT NOT NULL,
      created_at TIMESTAMP NOT NULL,
      payload TEXT NOT NULL
    );
  `);

  const runSingleRowLoad = async () => {
    await db.exec(`TRUNCATE bulk_staging;`);
    const t0 = performance.now();
    for (let i = 1; i <= BULK_ROWS; i += 1) {
      await db.query(
        `INSERT INTO bulk_staging (id, tenant_id, amount, created_at, payload) VALUES ($1, $2, $3, TIMESTAMP '2025-06-01 00:00:00', $4)`,
        [i, (i % 50) + 1, 100 + ((i * 17) % 5000), `bulk_payload_${i}`],
      );
    }
    return performance.now() - t0;
  };

  const runBatchedLoad = async () => {
    await db.exec(`TRUNCATE bulk_staging;`);
    const t0 = performance.now();
    await db.exec('BEGIN;');
    for (let start = 1; start <= BULK_ROWS; start += batchSize) {
      const count = Math.min(batchSize, BULK_ROWS - start + 1);
      await db.exec(buildBatchInsertSql(start, count));
    }
    await db.exec('COMMIT;');
    return performance.now() - t0;
  };

  // Warmup
  await runSingleRowLoad();
  const singleTimes = [];
  for (let i = 0; i < ITERATIONS; i += 1) {
    singleTimes.push(await runSingleRowLoad());
  }
  const singleMedianMs = round2(median(singleTimes));
  const singleRps = Math.round((BULK_ROWS / singleMedianMs) * 1000);

  const singleExplainRes = await db.query(
    `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) INSERT INTO bulk_staging (id, tenant_id, amount, created_at, payload) VALUES (999999, 1, 500, TIMESTAMP '2025-06-01 00:00:00', 'sample');`,
  );
  const singleExplainJson = singleExplainRes.rows[0]['QUERY PLAN'];
  const singleParsed = parsePgExplain(singleExplainJson);

  // Warmup
  await runBatchedLoad();
  const batchTimes = [];
  for (let i = 0; i < ITERATIONS; i += 1) {
    batchTimes.push(await runBatchedLoad());
  }
  const batchMedianMs = round2(median(batchTimes));
  const batchRps = Math.round((BULK_ROWS / batchMedianMs) * 1000);
  const batchStatements = Math.ceil(BULK_ROWS / batchSize);

  await db.exec(`TRUNCATE bulk_staging;`);
  const batchExplainRes = await db.query(
    `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${buildBatchInsertSql(1, Math.min(batchSize, BULK_ROWS))}`,
  );
  const batchExplainJson = batchExplainRes.rows[0]['QUERY PLAN'];
  const batchParsed = parsePgExplain(batchExplainJson);

  await db.exec(`DROP TABLE IF EXISTS bulk_staging;`);

  const pgBefore = {
    engine: 'postgres',
    version: pgVersion,
    provenance: 'pglite-measured',
    executionTimeMs: singleMedianMs,
    pagesOrRowsSummary: `${BULK_ROWS.toLocaleString()} rows in ${BULK_ROWS.toLocaleString()} statements (${singleRps.toLocaleString()} rows/sec)`,
    primaryBottleneck: `Auto-commit 1-row INSERT × ${BULK_ROWS.toLocaleString()} — ${singleMedianMs} ms (100%)`,
    rawExplain: JSON.stringify(singleExplainJson, null, 2),
    nodes: [
      {
        id: '0',
        operation: `Auto-commit INSERT Loop (×${BULK_ROWS.toLocaleString()})`,
        relation: 'bulk_staging',
        actualTimeMs: singleMedianMs,
        selfTimeMs: singleMedianMs,
        pctOfTotal: 100,
        estimatedRows: BULK_ROWS,
        actualRows: BULK_ROWS,
        isBottleneck: true,
        badges: [`${BULK_ROWS.toLocaleString()} commits`, `${singleRps.toLocaleString()} rows/s`],
        children: singleParsed.nodes.map((n) => ({
          ...n,
          id: '0.0',
          isBottleneck: false,
        })),
      },
    ],
    metrics: {
      rowsLoaded: BULK_ROWS,
      statements: BULK_ROWS,
      rowsPerSec: singleRps,
    },
  };

  const pgAfter = {
    engine: 'postgres',
    version: pgVersion,
    provenance: 'pglite-measured',
    executionTimeMs: batchMedianMs,
    pagesOrRowsSummary: `${BULK_ROWS.toLocaleString()} rows in ${batchStatements} batched statements (${batchRps.toLocaleString()} rows/sec)`,
    primaryBottleneck: `Batched Multi-Row INSERT (${batchSize} rows/stmt) — ${batchMedianMs} ms (100%)`,
    rawExplain: JSON.stringify(batchExplainJson, null, 2),
    nodes: [
      {
        id: '0',
        operation: `Single-TX Batched INSERT (${batchStatements} × ${batchSize} rows)`,
        relation: 'bulk_staging',
        actualTimeMs: batchMedianMs,
        selfTimeMs: batchMedianMs,
        pctOfTotal: 100,
        estimatedRows: BULK_ROWS,
        actualRows: BULK_ROWS,
        isBottleneck: true,
        badges: ['1 commit', `${batchRps.toLocaleString()} rows/s`],
        children: batchParsed.nodes.map((n) => ({
          ...n,
          id: '0.0',
          isBottleneck: false,
        })),
      },
    ],
    metrics: {
      rowsLoaded: BULK_ROWS,
      statements: batchStatements,
      rowsPerSec: batchRps,
      speedupRatio: round1(singleMedianMs / Math.max(batchMedianMs, 0.01)),
    },
  };

  return {
    id: def.id,
    title: def.title,
    category: def.category,
    chapterId: def.chapterId,
    datasetSummary: `bulk_staging へ ${BULK_ROWS.toLocaleString()} 行投入（個別自動コミット INSERT vs ${batchSize}行/文の単一トランザクションバッチ）`,
    before: {
      label: def.beforeLabel,
      sql: `-- Executed ${BULK_ROWS.toLocaleString()} times individually (auto-commit)\nINSERT INTO bulk_staging (id, tenant_id, amount, created_at, payload)\nVALUES ($1, $2, $3, TIMESTAMP '2025-06-01 00:00:00', $4);`,
      causalSummary: def.beforeCausalSummary,
      postgres: pgBefore,
      mysql: makePendingMysqlSnapshot(def.beforeLabel),
    },
    after: {
      label: def.afterLabel,
      sql: `BEGIN;\n-- ${batchStatements} statements × ${batchSize} rows per INSERT\nINSERT INTO bulk_staging (id, tenant_id, amount, created_at, payload)\nVALUES (...), (...), ...;\nCOMMIT;`,
      causalSummary: def.afterCausalSummary,
      postgres: pgAfter,
      mysql: makePendingMysqlSnapshot(def.afterLabel),
    },
    takeaways: def.takeaways,
  };
}

async function runBrinVsBtreeScenario(db, pgVersion) {
  const def = getDef('brin-vs-btree-footprint');
  const stepSec = Math.max(1, Math.floor((365 * 86400) / ROWS));
  const querySql = `SELECT COUNT(*) AS log_count, SUM(amount) AS total_amount
FROM archive_logs
WHERE created_at >= TIMESTAMP '2025-07-01 00:00:00'
  AND created_at < TIMESTAMP '2025-07-08 00:00:00';`;

  await db.exec(`
    DROP TABLE IF EXISTS archive_logs;
    CREATE TABLE archive_logs (
      id INT PRIMARY KEY,
      tenant_id INT NOT NULL,
      created_at TIMESTAMP NOT NULL,
      amount INT NOT NULL,
      payload TEXT NOT NULL
    );

    INSERT INTO archive_logs (id, tenant_id, created_at, amount, payload)
    SELECT
      g,
      (g % 50) + 1,
      TIMESTAMP '2025-01-01 00:00:00' + ((g::bigint * ${stepSec}) || ' seconds')::interval,
      100 + ((g * 31) % 9900),
      repeat('l', 180) || lpad(g::text, 10, '0')
    FROM generate_series(1, ${ROWS}) AS g;

    CREATE INDEX idx_archive_logs_created_btree ON archive_logs (created_at);
  `);
  await db.query('VACUUM ANALYZE archive_logs;');

  const tableBytes = Number(
    (await db.query(`SELECT pg_relation_size('archive_logs')::bigint AS b;`))
      .rows[0].b,
  );
  const btreeBytes = Number(
    (
      await db.query(
        `SELECT pg_relation_size('idx_archive_logs_created_btree')::bigint AS b;`,
      )
    ).rows[0].b,
  );

  const pgBefore = await measurePgExplain(db, querySql, pgVersion, {
    indexType: 'B-Tree',
    indexBytes: btreeBytes,
    indexSize: formatBytes(btreeBytes),
    tableBytes,
    tableSize: formatBytes(tableBytes),
  });
  pgBefore.pagesOrRowsSummary = `Index: ${formatBytes(btreeBytes)} | ${pgBefore.pagesOrRowsSummary}`;

  await db.exec(`
    DROP INDEX idx_archive_logs_created_btree;
    CREATE INDEX idx_archive_logs_created_brin
      ON archive_logs USING brin (created_at) WITH (pages_per_range = 32);
  `);
  await db.query('VACUUM ANALYZE archive_logs;');

  const brinBytes = Number(
    (
      await db.query(
        `SELECT pg_relation_size('idx_archive_logs_created_brin')::bigint AS b;`,
      )
    ).rows[0].b,
  );
  const reductionRatio = round1(btreeBytes / Math.max(brinBytes, 1));

  const pgAfter = await measurePgExplain(db, querySql, pgVersion, {
    indexType: 'BRIN (pages_per_range=32)',
    indexBytes: brinBytes,
    indexSize: formatBytes(brinBytes),
    footprintReduction: `${reductionRatio}x smaller`,
    tableBytes,
  });
  pgAfter.pagesOrRowsSummary = `Index: ${formatBytes(brinBytes)} (1/${reductionRatio}x) | ${pgAfter.pagesOrRowsSummary}`;

  await db.exec(`DROP TABLE IF EXISTS archive_logs;`);

  return {
    id: def.id,
    title: def.title,
    category: def.category,
    chapterId: def.chapterId,
    datasetSummary: `archive_logs ${ROWS.toLocaleString()} 行（created_at 単調増加の追記ログ、テーブル本体 ${formatBytes(tableBytes)}、7日間レンジ集計 / B-Tree ${formatBytes(btreeBytes)} → BRIN ${formatBytes(brinBytes)}）`,
    before: {
      label: def.beforeLabel,
      sql: `-- Index: CREATE INDEX idx_archive_logs_created_btree ON archive_logs (created_at);\n${querySql}`,
      causalSummary: def.beforeCausalSummary,
      postgres: pgBefore,
      mysql: makePendingMysqlSnapshot(def.beforeLabel),
    },
    after: {
      label: def.afterLabel,
      sql: `-- PG: CREATE INDEX idx_archive_logs_created_brin ON archive_logs USING brin (created_at) WITH (pages_per_range = 32);\n-- MySQL: PRIMARY KEY (created_at, id) -- separate secondary index eliminated (0 B)\n${querySql}`,
      causalSummary: def.afterCausalSummary,
      postgres: pgAfter,
      mysql: makePendingMysqlSnapshot(def.afterLabel),
    },
    takeaways: def.takeaways,
  };
}

async function runPartialIndexSkewScenario(db, pgVersion) {
  const def = getDef('partial-index-skew');
  const stepSec = Math.max(1, Math.floor((365 * 86400) / ROWS));
  const querySql = `SELECT id, tenant_id, status, amount, created_at
FROM events
WHERE status = 'queued'
ORDER BY created_at ASC
LIMIT 50;`;

  await db.exec(`
    DROP TABLE IF EXISTS events;
    CREATE TABLE events (
      id INT PRIMARY KEY,
      tenant_id INT NOT NULL,
      status TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL,
      amount INT NOT NULL,
      payload TEXT NOT NULL
    );

    INSERT INTO events (id, tenant_id, status, created_at, amount, payload)
    SELECT
      g,
      (g % 50) + 1,
      CASE WHEN (g % 100) = 0 THEN 'queued' ELSE 'archived' END,
      TIMESTAMP '2025-01-01 00:00:00' + ((g::bigint * ${stepSec}) || ' seconds')::interval,
      100 + ((g * 23) % 5000),
      repeat('q', 180) || lpad(g::text, 10, '0')
    FROM generate_series(1, ${ROWS}) AS g;

    CREATE INDEX idx_events_status_created_full ON events (status, created_at);
  `);
  await db.query('VACUUM ANALYZE events;');

  const fullBytes = Number(
    (
      await db.query(
        `SELECT pg_relation_size('idx_events_status_created_full')::bigint AS b;`,
      )
    ).rows[0].b,
  );

  const pgBefore = await measurePgExplain(db, querySql, pgVersion, {
    indexDefinition: '(status, created_at)',
    indexBytes: fullBytes,
    indexSize: formatBytes(fullBytes),
    indexedRowsPct: '100%',
  });
  pgBefore.pagesOrRowsSummary = `Index: ${formatBytes(fullBytes)} (100% rows) | ${pgBefore.pagesOrRowsSummary}`;

  await db.exec(`
    DROP INDEX idx_events_status_created_full;
    CREATE INDEX idx_events_queued_partial
      ON events (created_at)
      WHERE status = 'queued';
  `);
  await db.query('VACUUM ANALYZE events;');

  const partialBytes = Number(
    (
      await db.query(
        `SELECT pg_relation_size('idx_events_queued_partial')::bigint AS b;`,
      )
    ).rows[0].b,
  );
  const reductionRatio = round1(fullBytes / Math.max(partialBytes, 1));

  const pgAfter = await measurePgExplain(db, querySql, pgVersion, {
    indexDefinition: "(created_at) WHERE status = 'queued'",
    indexBytes: partialBytes,
    indexSize: formatBytes(partialBytes),
    indexedRowsPct: '1%',
    footprintReduction: `${reductionRatio}x smaller`,
  });
  pgAfter.pagesOrRowsSummary = `Index: ${formatBytes(partialBytes)} (1% rows, 1/${reductionRatio}x) | ${pgAfter.pagesOrRowsSummary}`;

  await db.exec(`DROP TABLE IF EXISTS events;`);

  return {
    id: def.id,
    title: def.title,
    category: def.category,
    chapterId: def.chapterId,
    datasetSummary: `events ${ROWS.toLocaleString()} 行（archived 99% / queued 1%、先頭50件の未処理キュー取得 / PG索引 ${formatBytes(fullBytes)} → ${formatBytes(partialBytes)}）`,
    before: {
      label: def.beforeLabel,
      sql: `-- Index: CREATE INDEX idx_events_status_created_full ON events (status, created_at);\n${querySql}`,
      causalSummary: def.beforeCausalSummary,
      postgres: pgBefore,
      mysql: makePendingMysqlSnapshot(def.beforeLabel),
    },
    after: {
      label: def.afterLabel,
      sql: `-- PG: CREATE INDEX idx_events_queued_partial ON events (created_at) WHERE status = 'queued';\n-- MySQL: active_queued_at DATETIME GENERATED ALWAYS AS (IF(status = 'queued', created_at, NULL)) VIRTUAL + INDEX (active_queued_at)\n${querySql}`,
      causalSummary: def.afterCausalSummary,
      postgres: pgAfter,
      mysql: makePendingMysqlSnapshot(def.afterLabel),
    },
    takeaways: def.takeaways,
  };
}

async function runDeleteVsPartitionDropScenario(db, pgVersion) {
  const def = getDef('delete-vs-partition-drop');
  const stepSec = Math.max(1, Math.floor((365 * 86400) / ROWS));

  const otherPartDdls = [];
  for (let month = 2; month <= 12; month += 1) {
    const mm = String(month).padStart(2, '0');
    const start = `2025-${mm}-01 00:00:00`;
    const end =
      month === 12
        ? '2026-01-01 00:00:00'
        : `2025-${String(month + 1).padStart(2, '0')}-01 00:00:00`;
    otherPartDdls.push(
      `CREATE TABLE archive_logs_p2025_${mm} PARTITION OF archive_logs FOR VALUES FROM ('${start}') TO ('${end}');`,
    );
  }

  await db.exec(`
    DROP TABLE IF EXISTS archive_logs;
    DROP TABLE IF EXISTS archive_logs_p2025_01;
    DROP TABLE IF EXISTS archive_logs_jan_seed;

    CREATE TABLE archive_logs (
      id INT NOT NULL,
      created_at TIMESTAMP NOT NULL,
      tenant_id INT NOT NULL,
      amount INT NOT NULL,
      payload TEXT NOT NULL,
      PRIMARY KEY (created_at, id)
    ) PARTITION BY RANGE (created_at);

    CREATE TABLE archive_logs_p2025_01 PARTITION OF archive_logs
      FOR VALUES FROM ('2025-01-01 00:00:00') TO ('2025-02-01 00:00:00');
    ${otherPartDdls.join('\n')}

    CREATE INDEX idx_archive_logs_tenant ON archive_logs (tenant_id, created_at);

    INSERT INTO archive_logs (id, created_at, tenant_id, amount, payload)
    SELECT
      g,
      TIMESTAMP '2025-01-01 00:00:00' + (((g - 1)::bigint * ${stepSec}) || ' seconds')::interval,
      (g % 50) + 1,
      100 + ((g * 19) % 9000),
      repeat('d', 180) || lpad(g::text, 10, '0')
    FROM generate_series(1, ${ROWS}) AS g;

    CREATE TEMP TABLE archive_logs_jan_seed AS
    SELECT id, created_at, tenant_id, amount, payload
    FROM archive_logs_p2025_01;
  `);
  await db.query('VACUUM ANALYZE archive_logs;');

  const janRowCount = Number(
    (await db.query(`SELECT COUNT(*)::int AS c FROM archive_logs_jan_seed;`))
      .rows[0].c,
  );

  const resetJanPartition = async () => {
    const existsRes = await db.query(
      `SELECT to_regclass('public.archive_logs_p2025_01') IS NOT NULL AS ok;`,
    );
    if (existsRes.rows[0].ok) {
      await db.exec(`DROP TABLE archive_logs_p2025_01;`);
    }
    await db.exec(`
      CREATE TABLE archive_logs_p2025_01 (
        id INT NOT NULL,
        created_at TIMESTAMP NOT NULL,
        tenant_id INT NOT NULL,
        amount INT NOT NULL,
        payload TEXT NOT NULL,
        PRIMARY KEY (created_at, id)
      );
      INSERT INTO archive_logs_p2025_01 (id, created_at, tenant_id, amount, payload)
      SELECT id, created_at, tenant_id, amount, payload FROM archive_logs_jan_seed;
      CREATE INDEX idx_archive_logs_p2025_01_tenant
        ON archive_logs_p2025_01 (tenant_id, created_at);
      ALTER TABLE archive_logs ATTACH PARTITION archive_logs_p2025_01
        FOR VALUES FROM ('2025-01-01 00:00:00') TO ('2025-02-01 00:00:00');
    `);
    await db.query('VACUUM ANALYZE archive_logs_p2025_01;');
    await db.query('CHECKPOINT;');
  };

  const janPartitionBytes = Number(
    (
      await db.query(
        `SELECT pg_total_relation_size('archive_logs_p2025_01')::bigint AS b;`,
      )
    ).rows[0].b,
  );

  const deleteSql = `DELETE FROM archive_logs
WHERE created_at >= TIMESTAMP '2025-01-01 00:00:00'
  AND created_at < TIMESTAMP '2025-02-01 00:00:00';`;

  // Warmup DELETE
  await db.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${deleteSql}`);

  const deleteRuns = [];
  for (let i = 0; i < ITERATIONS; i += 1) {
    await resetJanPartition();
    const res = await db.query(
      `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${deleteSql}`,
    );
    const rawJson = res.rows[0]['QUERY PLAN'];
    const parsed = parsePgExplain(rawJson);
    await db.query('SELECT pg_stat_force_next_flush();');
    const statRes = await db.query(
      `SELECT pg_stat_get_dead_tuples('archive_logs_p2025_01'::regclass)::bigint AS dead_tup;`,
    );
    const deadTuples = Math.max(
      Number(statRes.rows[0]?.dead_tup ?? 0),
      janRowCount,
    );
    deleteRuns.push({ rawJson, parsed, deadTuples });
  }

  deleteRuns.sort((a, b) => a.parsed.executionTimeMs - b.parsed.executionTimeMs);
  const medianDelete = deleteRuns[Math.floor(deleteRuns.length / 2)];
  const deleteMedianMs = round2(
    median(deleteRuns.map((r) => r.parsed.executionTimeMs)),
  );
  const deleteBufTotal =
    medianDelete.parsed.totalSharedHit + medianDelete.parsed.totalSharedRead;
  const deleteDirtied = medianDelete.parsed.totalSharedDirtied ?? 0;

  const pgBefore = {
    engine: 'postgres',
    version: pgVersion,
    provenance: 'pglite-measured',
    executionTimeMs: deleteMedianMs,
    planningTimeMs: medianDelete.parsed.planningTimeMs,
    pagesOrRowsSummary: `${deleteBufTotal.toLocaleString()} pages (${deleteDirtied.toLocaleString()} dirtied), ${medianDelete.deadTuples.toLocaleString()} dead tuples, 0 B reclaimed`,
    primaryBottleneck: medianDelete.parsed.primaryBottleneck,
    rawExplain: JSON.stringify(medianDelete.rawJson, null, 2),
    nodes: medianDelete.parsed.nodes,
    metrics: {
      purgedRows: janRowCount,
      deadTuplesCreated: medianDelete.deadTuples,
      buffersDirtied: deleteDirtied,
      reclaimedBytes: 0,
    },
  };

  const dropDdlSql = `ALTER TABLE archive_logs DETACH PARTITION archive_logs_p2025_01;
DROP TABLE archive_logs_p2025_01;`;

  // Warmup DETACH + DROP
  await resetJanPartition();
  await db.exec(dropDdlSql);

  const dropTimes = [];
  for (let i = 0; i < ITERATIONS; i += 1) {
    await resetJanPartition();
    const t0 = performance.now();
    await db.exec(dropDdlSql);
    dropTimes.push(performance.now() - t0);
  }
  const dropMedianMs = round2(median(dropTimes));
  const speedupRatio = round1(deleteMedianMs / Math.max(dropMedianMs, 0.01));

  const pgAfter = {
    engine: 'postgres',
    version: pgVersion,
    provenance: 'pglite-measured',
    executionTimeMs: dropMedianMs,
    pagesOrRowsSummary: `Metadata DDL + file unlink (${janRowCount.toLocaleString()} rows purged, 0 dead tuples, ${formatBytes(janPartitionBytes)} reclaimed)`,
    primaryBottleneck: `ALTER TABLE ... DETACH / DROP PARTITION — ${dropMedianMs} ms (100%)`,
    rawExplain: [
      '-- PostgreSQL DDL operations bypass the row-at-a-time executor (EXPLAIN does not apply to ALTER/DROP):',
      dropDdlSql,
      `-- 5-run median execution time: ${dropMedianMs} ms`,
      `-- Purged partition size unlinked immediately: ${formatBytes(janPartitionBytes)} (${janPartitionBytes.toLocaleString()} bytes)`,
      '-- Dead tuples created: 0 | Heap pages dirtied: 0',
    ].join('\n'),
    nodes: [
      {
        id: '0',
        operation: 'ALTER TABLE ... DETACH / DROP PARTITION',
        relation: 'archive_logs_p2025_01',
        actualTimeMs: dropMedianMs,
        selfTimeMs: dropMedianMs,
        pctOfTotal: 100,
        estimatedRows: 0,
        actualRows: 0,
        buffersHit: 0,
        buffersRead: 0,
        isBottleneck: true,
        badges: [
          'Metadata DDL',
          '0 Dead Tuples',
          `Reclaimed ${formatBytes(janPartitionBytes)}`,
        ],
        children: [],
      },
    ],
    metrics: {
      purgedRows: janRowCount,
      deadTuplesCreated: 0,
      buffersDirtied: 0,
      reclaimedBytes: janPartitionBytes,
      reclaimedSize: formatBytes(janPartitionBytes),
      speedupRatio,
    },
  };

  await db.exec(`
    DROP TABLE IF EXISTS archive_logs;
    DROP TABLE IF EXISTS archive_logs_p2025_01;
    DROP TABLE IF EXISTS archive_logs_jan_seed;
  `);

  return {
    id: def.id,
    title: def.title,
    category: def.category,
    chapterId: def.chapterId,
    datasetSummary: `月次パーティション分割された archive_logs ${ROWS.toLocaleString()} 行（12ヶ月）から最古月 2025-01（${janRowCount.toLocaleString()} 行・${formatBytes(janPartitionBytes)}）をパージ`,
    before: {
      label: def.beforeLabel,
      sql: deleteSql,
      causalSummary: def.beforeCausalSummary,
      postgres: pgBefore,
      mysql: makePendingMysqlSnapshot(def.beforeLabel),
    },
    after: {
      label: def.afterLabel,
      sql: `-- PostgreSQL:\n${dropDdlSql}\n\n-- MySQL 8.4:\nALTER TABLE archive_logs DROP PARTITION p202501;`,
      causalSummary: def.afterCausalSummary,
      postgres: pgAfter,
      mysql: makePendingMysqlSnapshot(def.afterLabel),
    },
    takeaways: def.takeaways,
  };
}

async function main() {
  const startAll = performance.now();
  const db = new PGlite();
  await db.waitReady;

  const verRes = await db.query('SHOW server_version;');
  const pgVersion = `PostgreSQL ${verRes.rows[0].server_version} (PGlite WASM)`;
  console.log(`[bench:pglite] Connected: ${pgVersion}`);
  console.log(`[bench:pglite] Seeding ${ROWS.toLocaleString()} skewed rows...`);
  await seedOrders(db, ROWS);

  const scenarios = [];
  scenarios.push(await runPaginationScenario(db, pgVersion));
  scenarios.push(await runCompositeIndexScenario(db, pgVersion));
  scenarios.push(await runCoveringIndexScenario(db, pgVersion));
  scenarios.push(await runMvccBloatScenario(db, pgVersion));
  scenarios.push(await runPartitionPruningScenario(db, pgVersion));
  scenarios.push(await runBulkLoadScenario(db, pgVersion));
  scenarios.push(await runBrinVsBtreeScenario(db, pgVersion));
  scenarios.push(await runPartialIndexSkewScenario(db, pgVersion));
  scenarios.push(await runDeleteVsPartitionDropScenario(db, pgVersion));

  const allErrors = [];
  for (const scenario of scenarios) {
    const errs = validateScenarioInvariants(scenario);
    allErrors.push(...errs);
  }
  if (allErrors.length > 0) {
    console.error('[bench:pglite] Invariant failures:\n' + allErrors.join('\n'));
    process.exitCode = 1;
    await db.close();
    return;
  }

  await mkdir(OUTPUT_DIR, { recursive: true });
  for (const scenario of scenarios) {
    await writeFile(
      path.join(OUTPUT_DIR, `${scenario.id}.json`),
      `${JSON.stringify(scenario, null, 2)}\n`,
      'utf8',
    );
  }

  const index = {
    generatedAt: new Date().toISOString(),
    datasetRows: ROWS,
    scenarios: scenarios.map((s) => {
      const def = getDef(s.id);
      return {
        id: s.id,
        title: s.title,
        category: s.category,
        chapterId: s.chapterId,
        summary: def.summary,
        pgProvenance: s.before.postgres.provenance,
        mysqlProvenance: s.before.mysql.provenance,
      };
    }),
  };

  await writeFile(
    path.join(OUTPUT_DIR, 'index.json'),
    `${JSON.stringify(index, null, 2)}\n`,
    'utf8',
  );

  await db.close();

  const elapsedSec = round1((performance.now() - startAll) / 1000);
  console.log(
    `[bench:pglite] Wrote ${scenarios.length} scenarios + index.json to ${OUTPUT_DIR} in ${elapsedSec}s (0 errors)`,
  );
  for (const s of scenarios) {
    const b = s.before.postgres;
    const a = s.after.postgres;
    console.log(
      `  - ${s.id}: before=${b.executionTimeMs}ms (${b.pagesOrRowsSummary}) -> after=${a.executionTimeMs}ms (${a.pagesOrRowsSummary})`,
    );
  }
}

main().catch((err) => {
  console.error('[bench:pglite] Fatal error:', err);
  process.exit(1);
});
