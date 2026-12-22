#!/usr/bin/env node
import { loadConfig } from './core/config.js';
import { createProviders } from './providers/index.js';
import { Router } from './core/router.js';
import { createApp } from './server/app.js';
import { createLogger } from './utils/logger.js';

function main(): void {
  const configPath = process.argv[2] ?? process.env.AI_ROUTER_CONFIG ?? 'config/config.yaml';

  // Read logLevel before full validation so config errors themselves get logged nicely.
  const bootLogger = createLogger('info');
  let config;
  try {
    config = loadConfig(configPath);
  } catch (err) {
    bootLogger.error((err as Error).message);
    process.exit(1);
  }

  const logger = createLogger(config.logLevel);

  let providers;
  try {
    providers = createProviders(config.providers);
  } catch (err) {
    logger.error((err as Error).message);
    process.exit(1);
  }

  const router = new Router(providers, config, logger);
  const app = createApp(router, logger);

  const server = app.listen(config.port, () => {
    logger.info(`ai-router listening on http://localhost:${config.port}`);
    logger.info(`  Anthropic-compatible: POST http://localhost:${config.port}/v1/messages`);
    logger.info(`  OpenAI-compatible:    POST http://localhost:${config.port}/v1/chat/completions`);
    logger.info(`Configured providers: ${[...providers.keys()].join(', ')}`);
  });

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, () => {
      logger.info(`Received ${signal}, shutting down`);
      server.close(() => process.exit(0));
    });
  }
}

main();
