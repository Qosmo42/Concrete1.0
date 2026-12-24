import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { DatabaseService } from '../db/database.service.js';
import { RedisService } from '../infra/redis.service.js';
import { StorageService } from '../infra/storage.service.js';
import { AiClientService } from '../infra/ai-client.service.js';
import { Public } from '../common/auth.types.js';

@ApiTags('health')
@Public()
@Controller('health')
export class HealthController {
  constructor(
    private readonly db: DatabaseService,
    private readonly redis: RedisService,
    private readonly storage: StorageService,
    private readonly ai: AiClientService,
  ) {}

  @Get()
  async check() {
    const [pgOk, redisOk, s3Ok, aiHealth] = await Promise.all([
      this.db.ping().catch(() => false),
      this.redis
        .ping()
        .then((r) => r === 'PONG')
        .catch(() => false),
      this.storage.ping().catch(() => false),
      this.ai.health(),
    ]);

    return {
      status: pgOk && redisOk && s3Ok ? 'ok' : 'degraded',
      service: 'omnidesk-api',
      timestamp: new Date().toISOString(),
      dependencies: {
        postgres: pgOk ? 'ok' : 'error',
        redis: redisOk ? 'ok' : 'error',
        minio: s3Ok ? 'ok' : 'error',
        aiEngine: aiHealth.status,
        aiEngineMode: aiHealth.mode ?? 'unknown',
      },
    };
  }
}
