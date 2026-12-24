import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { drizzle, NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.js';

export const DEFAULT_TENANT_ID = '11111111-1111-4111-8111-111111111111';

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  public readonly pool: Pool;
  public readonly db: NodePgDatabase<typeof schema>;

  constructor() {
    const connectionString =
      process.env.DATABASE_URL ||
      'postgresql://omnidesk:omnidesk_dev_pass@127.0.0.1:54388/omnidesk';
    this.pool = new Pool({
      connectionString,
      max: 15,
    });
    this.db = drizzle(this.pool, { schema });
  }

  async ping(): Promise<boolean> {
    const res = await this.pool.query('SELECT 1 AS ok');
    return res.rows[0]?.ok === 1;
  }

  async onModuleDestroy() {
    await this.pool.end();
  }
}
