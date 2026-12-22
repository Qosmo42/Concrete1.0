import 'dotenv/config';
import { createJoseFitVerifier } from './auth.js';
import { LiteLLMClient } from './litellm.js';
import { createApp } from './server.js';

function envBool(value: string | undefined): boolean {
  if (!value) return false;
  const normalized = value.trim().toLowerCase();
  return normalized === 'true' || normalized === '1' || normalized === 'yes';
}

const port = Number(process.env.PORT ?? 8080);
const litellmBaseUrl = process.env.LITELLM_BASE_URL?.trim() || 'http://localhost:4000';
const litellmMasterKey = process.env.LITELLM_MASTER_KEY?.trim() || '';
const callbackSecret = process.env.CALLBACK_HMAC_SECRET?.trim() || '';
const forgeAppId = process.env.FORGE_APP_ID?.trim() || undefined;
const forgeJwksUrl = process.env.FORGE_JWKS_URL?.trim() || undefined;
const allowUnverifiedDevTokens = envBool(process.env.ALLOW_UNVERIFIED_DEV_TOKENS);

const authVerifier = createJoseFitVerifier({
  jwksUrl: forgeJwksUrl,
  forgeAppId,
  allowUnverifiedDevTokens,
});

const litellmClient = new LiteLLMClient({
  baseUrl: litellmBaseUrl,
  masterKey: litellmMasterKey,
  defaultClaudeModel: process.env.LITELLM_DEFAULT_CLAUDE_MODEL,
  defaultCodexModel: process.env.LITELLM_DEFAULT_CODEX_MODEL,
});

const app = createApp({
  authVerifier,
  litellmClient,
  callbackSecret,
  healthFlags: {
    litellmConfigured: Boolean(process.env.LITELLM_BASE_URL?.trim() || litellmMasterKey),
    geminiConfigured:
      Boolean(process.env.GEMINI_API_KEY?.trim()) || envBool(process.env.GEMINI_CONFIGURED),
    anthropicConfigured:
      Boolean(process.env.ANTHROPIC_API_KEY?.trim()) || envBool(process.env.ANTHROPIC_CONFIGURED),
    openaiConfigured:
      Boolean(process.env.OPENAI_API_KEY?.trim()) || envBool(process.env.OPENAI_CONFIGURED),
  },
});

if (!callbackSecret) {
  console.warn('[forge-remote] CALLBACK_HMAC_SECRET is not set; signed callbacks will not be verifiable.');
}

if (allowUnverifiedDevTokens) {
  console.warn('[forge-remote] ALLOW_UNVERIFIED_DEV_TOKENS is enabled. Do not use in production.');
}

app.listen(port, () => {
  console.log(`[forge-remote] Listening on port ${port}`);
});
