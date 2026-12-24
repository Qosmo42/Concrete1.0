# AI providers and custom APIs

Deciplain works with the AI providers you choose. There is no Deciplain account, no built-in provider and no usage
limits of its own. Open **Settings → AI providers** to add a provider or change a role's model at any time.

![Settings, AI providers](../screenshots/ai-providers.png){ .dp-shot }

## Ready-made providers

| Provider | Address | Key | Billing |
|---|---|---|---|
| OpenRouter | `https://openrouter.ai/api/v1` | From your OpenRouter account | By OpenRouter. Some models are offered free, and are marked as listed. |
| OpenAI | `https://api.openai.com/v1` | From your OpenAI account | By OpenAI, at its own prices |
| Anthropic | `https://api.anthropic.com` | From your Claude Platform account | By Anthropic, at its own prices |
| Ollama (this computer) | `http://localhost:11434/v1` | None | None |
| LM Studio (this computer) | `http://localhost:1234/v1` | None | None |
| llama.cpp server (this computer) | `http://localhost:8080/v1` | None | None |
| vLLM (this computer) | `http://localhost:8000/v1` | None | None |

!!! note "vLLM and port 8000"
    Deciplain's own local server uses port 8000 by default. If you run vLLM there too, start one of them on another
    port: `vllm serve <model> --port 8001` (then use `http://localhost:8001/v1`).

## Custom API providers

![A custom API provider](../screenshots/custom-provider.png){ .dp-shot }

Any service with an OpenAI- or Anthropic-compatible API works, including third-party gateways, free providers and
your own servers. Choose **Custom API provider**, then enter:

| Field | What to enter |
|---|---|
| **Provider name** | Any name you like |
| **API format** | **OpenAI-compatible (Chat Completions)**, which most providers use, or **Anthropic-compatible (Messages)** |
| **Address** | The API address from the provider's documentation, often ending in `/v1` |
| **API key** | The key from your account with that service. Leave it empty only if the provider needs none. |

## Choosing models

After a provider is added, Deciplain asks it for its model list. Pick a model for the Guide and one for the
Architect; they may differ. If a provider publishes no list, choose **Enter a model ID instead** and type the ID
exactly as the provider's documentation names it.

Listing models does not prove that a model answers. Your first message is the real test, and Deciplain reports what
actually happened.

## What Deciplain promises about providers

- **No silent switches.** Deciplain never moves you from a free model to a paid one, and never substitutes another
  model or role.
- **Honest costs.** A cost is shown as the provider reported it, as an estimate from listed prices, or as unknown.
  Deciplain never invents prices.
- **The provider's own limits apply.** Deciplain does not work around provider quotas or rate limits.
- **Permissions stay put.** Changing a role's model never widens a project's existing permission.

## Keys

Keys are stored in your system keyring:

- Windows: Windows Credential Manager;
- macOS: the login Keychain;
- Linux: KDE Wallet, GNOME Keyring or KeePassXC through Secret Service.

You can also name an environment variable that holds the key instead.

Each key is bound to the address it was saved for, and is never sent anywhere else: not through a redirect, not to
another provider. Keys are never logged, never shown again and never exported. If you change a provider's address,
enter the key again.
