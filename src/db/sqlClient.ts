/**
 * Minimal single-statement SQL executor interface compatible with Forge SQL (ADR-0001).
 * Multi-statement SQL batches are unsupported; always pass a single SQL statement.
 */
export interface SqlExecutor {
  execute<T = Record<string, unknown>>(query: string, params?: unknown[]): Promise<T[]>;
}

/**
 * Adapter wrapping `@forge/sql` for production execution inside Forge.
 * Dynamically imports `@forge/sql` so unit tests using `createMemorySql()`
 * do not trigger Forge runtime initialization.
 */
export function createForgeSqlExecutor(): SqlExecutor {
  return {
    async execute<T = Record<string, unknown>>(query: string, params: unknown[] = []): Promise<T[]> {
      const { sql } = await import('@forge/sql');
      const isDdl = /^\s*(CREATE|ALTER|DROP|TRUNCATE)\b/i.test(query);
      let result: unknown;
      if (isDdl) {
        // Forge SQL runs `sql.prepare().execute()` under a DML-only DB user;
        // DDL statements must use the dedicated DDL endpoint via `sql.executeDDL()`.
        result = await sql.executeDDL(query);
      } else {
        let statement = sql.prepare(query);
        if (params.length > 0) {
          statement = statement.bindParams(...params);
        }
        result = await statement.execute();
      }
      if (Array.isArray(result)) {
        return result as T[];
      }
      if (result && typeof result === 'object' && 'rows' in result && Array.isArray((result as { rows: unknown }).rows)) {
        return (result as { rows: T[] }).rows;
      }
      return [];
    },
  };
}
