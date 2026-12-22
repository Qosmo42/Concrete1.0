import type { Provider } from './base.js';
import { AnthropicProvider } from './anthropic.js';
import { OpenAICompatibleProvider } from './openai.js';
import { OllamaProvider } from './ollama.js';
import type { ProviderConfig } from '../types/config.js';

export type { Provider } from './base.js';

/**
 * Instantiates one adapter per configured provider. Adding a new provider
 * kind means: write a class implementing Provider, add one line here.
 */
export function createProviders(configs: ProviderConfig[]): Map<string, Provider> {
  const providers = new Map<string, Provider>();

  for (const cfg of configs) {
    let provider: Provider;
    switch (cfg.kind) {
      case 'anthropic':
        provider = new AnthropicProvider(cfg);
        break;
      case 'openai':
        provider = new OpenAICompatibleProvider(cfg);
        break;
      case 'ollama':
        provider = new OllamaProvider(cfg);
        break;
      default: {
        const exhaustiveCheck: never = cfg.kind;
        throw new Error(`Unknown provider kind: ${exhaustiveCheck}`);
      }
    }

    if (providers.has(cfg.id)) {
      throw new Error(`Duplicate provider id in config: "${cfg.id}"`);
    }
    providers.set(cfg.id, provider);
  }

  return providers;
}
