import { Module, Controller, Get } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { PrismaModule } from './prisma/prisma.module.js';
import { AuthModule } from './auth/auth.module.js';
import { ServisModule } from './servis/servis.module.js';
import { AiModule } from './ai/ai.module.js';

@Controller()
class HealthController {
  @Get()
  health() {
    return { app: 'Bengkelin', status: 'ok' };
  }
}

@Module({
  controllers: [HealthController],
  imports: [
    // Rate limiting global: maksimal 30 request per 60 detik (endpoint login di-override lebih ketat)
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 30,
      },
    ]),
    PrismaModule,
    AuthModule,
    ServisModule,
    AiModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
