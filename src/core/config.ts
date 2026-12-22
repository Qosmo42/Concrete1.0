import { readFileSync } from 'node:fs';
import { load as parseYaml } from 'js-yaml';
import { ConfigSchema, type Config } from '../types/config.js';

export function loadConfig(path: string): Config {
  let raw: string;
  try {
    raw = readFileSync(path, 'utf-8');
  } catch (err) {
    throw new Error(
      `Could not read config file at "${path}". Copy config/config.example.yaml to config/config.yaml and edit it. (${(err as Error).message})`
    );
  }

  let parsed: unknown;
  try {
    parsed = parseYaml(raw);
  } catch (err) {
    throw new Error(`Config file at "${path}" is not valid YAML: ${(err as Error).message}`);
  }

  const result = ConfigSchema.safeParse(parsed);
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('\n');
    throw new Error(`Config file at "${path}" is invalid:\n${issues}`);
  }

  validateRouteReferences(result.data);
  return result.data;
}

/** Catch typos early: every route target must name a provider that exists. */
function validateRouteReferences(config: Config): void {
  const providerIds = new Set(config.providers.map((p) => p.id));
  for (const route of config.routes) {
    for (const target of route.targets) {
      if (!providerIds.has(target.provider)) {
        throw new Error(
          `Route "${route.match}" references unknown provider "${target.provider}". ` +
            `Known providers: ${[...providerIds].join(', ')}`
        );
      }
    }
  }
}
