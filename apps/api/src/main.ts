import 'reflect-metadata';
import { RequestMethod } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { DatabaseService } from './db/database.service.js';
import { runSeed } from './db/seed.js';
import { ensureDefaultAdminAndRoutes, runMigrations } from './db/migrations.js';
import { ensureFaqSchema, seedFaqDefaults } from './db/faq-migrations.js';
import { CryptoService } from './common/crypto.service.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    cors: { origin: true, credentials: true },
  });

  app.setGlobalPrefix('api', {
    exclude: [
      { path: 'faq', method: RequestMethod.GET },
      { path: 'faq/*path', method: RequestMethod.GET },
      { path: 'sitemap-faq.xml', method: RequestMethod.GET },
      { path: 'chat/*path', method: RequestMethod.GET },
      { path: '_portal', method: RequestMethod.GET },
      { path: '_portal/*path', method: RequestMethod.GET },
    ],
  });

  if (process.env.SWAGGER_ENABLED !== 'false') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('猎看Agent客服系统 (AIChat) API')
      .setDescription('多端自适应 AI 客服、CLI 技能化运维与统一 AI 能力中台核心接口')
      .setVersion('0.3.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  const db = app.get(DatabaseService);
  const crypto = app.get(CryptoService);

  const migResult = await runMigrations(db.pool);
  console.log(`[omnidesk-api] ${migResult.message}`);

  await ensureFaqSchema(db.pool);
  await ensureDefaultAdminAndRoutes(db.pool, crypto);

  if (process.env.SEED_DEMO_DATA === 'true') {
    const seedResult = await runSeed(db.pool);
    console.log(`[omnidesk-api] ${seedResult.message}`);
    const faqSeedResult = await seedFaqDefaults(db.pool);
    console.log(`[omnidesk-api] ${faqSeedResult.message}`);
  } else {
    console.log('[omnidesk-api] SEED_DEMO_DATA is disabled (clean production mode).');
  }

  const host = process.env.API_HOST || '0.0.0.0';
  const port = Number(process.env.API_PORT || 3100);
  await app.listen(port, host);
  console.log(`[omnidesk-api] Listening on http://${host}:${port}/api`);
}

bootstrap().catch((err) => {
  console.error('[omnidesk-api] Fatal startup error:', err);
  process.exit(1);
});
