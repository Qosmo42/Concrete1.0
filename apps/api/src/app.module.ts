import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { DatabaseService } from './db/database.service.js';
import { RedisService } from './infra/redis.service.js';
import { StorageService } from './infra/storage.service.js';
import { AiClientService } from './infra/ai-client.service.js';
import { CryptoService } from './common/crypto.service.js';
import { AuditService } from './common/audit.service.js';
import { JobsService } from './common/jobs.service.js';
import { AuthGuard } from './common/auth.guard.js';
import { RealtimeGateway } from './realtime/realtime.gateway.js';
import { HealthController } from './modules/health.controller.js';
import { AuthController } from './modules/auth.controller.js';
import { UsersController } from './modules/users.controller.js';
import { DashboardController } from './modules/dashboard.controller.js';
import { SitesController } from './modules/sites.controller.js';
import { ConversationsController } from './modules/conversations.controller.js';
import { AiOpsController } from './modules/ai-ops.controller.js';
import { AiProvidersController } from './modules/ai-providers.controller.js';
import { KnowledgeController } from './modules/knowledge.controller.js';
import { FaqController } from './modules/faq.controller.js';
import { AnalyticsController } from './modules/analytics.controller.js';
import { CliController } from './modules/cli.controller.js';
import { ReleasesController } from './modules/releases.controller.js';
import { SystemController } from './modules/system.controller.js';
import { JobsController } from './modules/jobs.controller.js';
import { AuditController } from './modules/audit.controller.js';
import { WidgetController } from './modules/widget.controller.js';
import { LeadsController } from './modules/leads.controller.js';
import { LeadsService } from './modules/leads.service.js';
import { KeywordsController } from './modules/keywords.controller.js';
import { FaqDocsController } from './modules/faq-docs.controller.js';
import { FaqPublicController } from './modules/faq-public.controller.js';
import { FaqService } from './modules/faq.service.js';
import { FaqPortalRenderService } from './modules/faq-portal-render.service.js';
import { DemoSiteService } from './modules/demo-site.service.js';
import { PromptsController } from './modules/prompts.controller.js';
import { PromptsService } from './modules/prompts.service.js';
import { ChatPageController } from './modules/chat-page.controller.js';
import { ChatPageService } from './modules/chat-page.service.js';
import { SiteAssetsController } from './modules/site-assets.controller.js';
import { EvolutionController } from './modules/evolution.controller.js';
import { EvolutionService } from './modules/evolution.service.js';

@Module({
  controllers: [
    HealthController,
    AuthController,
    UsersController,
    DashboardController,
    SitesController,
    ConversationsController,
    AiOpsController,
    AiProvidersController,
    KnowledgeController,
    FaqController,
    KeywordsController,
    FaqDocsController,
    FaqPublicController,
    AnalyticsController,
    CliController,
    ReleasesController,
    SystemController,
    JobsController,
    AuditController,
    WidgetController,
    LeadsController,
    PromptsController,
    ChatPageController,
    SiteAssetsController,
    EvolutionController,
  ],
  providers: [
    DatabaseService,
    RedisService,
    StorageService,
    AiClientService,
    CryptoService,
    AuditService,
    JobsService,
    RealtimeGateway,
    FaqService,
    FaqPortalRenderService,
    DemoSiteService,
    LeadsService,
    PromptsService,
    EvolutionService,
    ChatPageService,
    ChatPageController,
    ConversationsController,
    ReleasesController,
    {
      provide: APP_GUARD,
      useClass: AuthGuard,
    },
  ],
})
export class AppModule {}
