# Blepi Inbox

Aplicação interna para transformar descrições em português em tarefas estruturadas e criar cards no Trello. A aplicação não armazena tarefas em banco de dados.

## Requisitos

- Bun 1.x
- Chave do Google Gemini e, para o fallback, do OpenRouter
- Chave e token da API do Trello

## Configuração local

1. Copie `.env.example` para `.env.local`.
2. Configure as variáveis de IA, Trello e autenticação listadas no arquivo.
3. Instale dependências com `bun install`.
4. Gere o hash da senha de cada administrador com `bun run hash-password` e defina `SESSION_SECRET` (por exemplo, `openssl rand -base64 48`).
5. Inicie com `bun run dev` e abra `http://localhost:3000`.

## Autenticação

O Blepi Inbox é uma ferramenta interna com exatamente dois administradores, ambos com as mesmas permissões. Não há banco de dados, cadastro público nem provedor externo: as credenciais ficam somente no ambiente do servidor.

- `ADMIN_1_EMAIL` / `ADMIN_1_PASSWORD_HASH` e `ADMIN_2_EMAIL` / `ADMIN_2_PASSWORD_HASH`: email e hash bcrypt de cada administrador. Os emails são normalizados (espaços removidos, minúsculas) e não podem ser iguais.
- `SESSION_SECRET`: segredo aleatório com pelo menos 32 caracteres para assinar as sessões.

**Hashes em arquivos `.env`:** o Next.js expande `$VARIAVEL` em arquivos `.env`, o que apaga um hash bcrypt (`$2b$12$...`). Em `.env`/`.env.local`, escape cada `$` como `\$`; o `bun run hash-password` imprime as duas formas. Em painéis de variáveis (Coolify, Docker, Vercel), use o hash sem escape.

Se alguma variável estiver ausente ou inválida, o login fica desativado, as páginas redirecionam para `/login?setup=required` e as APIs respondem 503; o motivo é registrado no log do servidor.

**Sessões:** após o login, um JWT assinado (HS256, via `jose`) é guardado no cookie `blepi_session` (`HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` em produção) e vale por 7 dias. O token contém apenas o identificador e o email do administrador e uma impressão digital HMAC das credenciais atuais, nunca a senha nem o hash. Assinatura, expiração, emissor e audiência são verificados a cada requisição.

- Trocar o email ou a senha de um administrador invalida somente as sessões dele.
- Trocar `SESSION_SECRET` invalida as sessões de todos.
- Sair apaga o cookie de sessão.
- Após 5 tentativas incorretas em 15 minutos (por email ou por IP), o login é bloqueado temporariamente. O controle fica em memória na instância.

## Credenciais de serviços

- **Google Gemini:** crie uma chave em [aistudio.google.com/apikey](https://aistudio.google.com/apikey) e defina `GOOGLE_GENERATIVE_AI_API_KEY`.
- **OpenRouter:** crie uma chave em [openrouter.ai/keys](https://openrouter.ai/keys) e defina `OPENROUTER_API_KEY`.
- Nunca exponha essas chaves no navegador.
- **Trello:** gere uma API key em [trello.com/power-ups/admin](https://trello.com/power-ups/admin). Para obter um token de usuário com validade limitada, abra `https://trello.com/1/authorize?expiration=30days&name=Blepi%20Inbox&scope=read,write&response_type=token&key=YOUR_API_KEY`, substituindo `YOUR_API_KEY` pela chave. Conceda somente leitura e escrita necessárias para quadros, listas, etiquetas, cards e checklists. Trate a chave e o token como segredos.

## Inteligência artificial

O Gemini interpreta as tarefas e o OpenRouter assume automaticamente quando ele falha. Os provedores são chamados em sequência, nunca ao mesmo tempo, com o mesmo prompt e o mesmo schema Zod.

| Variável | Padrão | Uso |
| --- | --- | --- |
| `AI_PRIMARY_PROVIDER` | `google` | Primeiro provedor: `google` ou `openrouter` |
| `AI_FALLBACK_PROVIDER` | `openrouter` | Segundo provedor |
| `AI_FALLBACK_ENABLED` | `true` | `false` usa somente o primeiro provedor |
| `AI_TIMEOUT_MS` | `30000` | Limite por provedor (1000 a 45000); o total é limitado a 55 s |
| `AI_BOARD_HINTS` | vazio | Opcional: assunto de cada quadro do Trello, para a IA escolher o destino |
| `GOOGLE_GENERATIVE_AI_MODEL` | `gemini-3.5-flash-lite` | Modelo do Gemini |
| `OPENROUTER_MODEL` | `openrouter/free` | Único valor aceito; outros são ignorados com aviso no log |

- **Fallback:** ocorre em limite de uso, indisponibilidade, erro de rede, timeout, resposta inválida e erro de chave ou configuração. Entrada inválida, falta de sessão e erros do Trello não chamam a IA.
- **Tentativas:** uma geração por provedor. Se o OpenRouter recusar o structured output antes de gerar, o pedido é refeito como texto e o JSON é extraído e validado.
- **Custos:** as requisições ao OpenRouter levam preço máximo zero. No Gemini, a cobrança depende do projeto Google da chave: mantenha-o sem faturamento para ficar no nível gratuito.
- **Logs:** linhas `[ai]` trazem provedor, modelo, duração, categoria do erro e erros de validação, sem chaves nem conteúdo das tarefas.

Código em `lib/ai`: `config.ts` (variáveis), `providers.ts` (provedores), `prompt.ts` (prompt), `parse-task.ts` (extração e validação) e `interpret.ts` (execução e fallback). Para adicionar um provedor, inclua o nome em `config.ts` e a criação em `providers.ts`.

## Validação

`bun run test` (rede simulada, sem consumir cota), `bun run typecheck`, `bun run lint` e `bun run build`.

## Implantação no Coolify

1. Construa a imagem pelo `Dockerfile` do repositório.
2. Configure as variáveis do `.env.example` no ambiente de produção, incluindo os dois administradores e `SESSION_SECRET` (hashes sem escape no painel).
3. Configure o proxy reverso para encaminhar HTTPS e o host original corretamente ao Next.js.
4. Confirme a saúde em `/api/health` e faça login com cada administrador pela URL pública (HTTPS é necessário para o cookie `Secure`).

O container usa a saída standalone do Next.js e inclui uma verificação de saúde. Os dados de tarefas e respostas da API não são armazenados nem incluídos em cache.

## Segurança e limites

- Páginas, dados iniciais e APIs exigem uma sessão válida de administrador; a verificação ocorre no proxy e novamente junto às rotas protegidas.
- Uma configuração de autenticação incompleta ou inválida recusa todos os acessos. `/api/health` e os arquivos estáticos necessários ao PWA permanecem públicos.
- Endpoints de mutação também verificam origem e contexto de fetch; as credenciais do Trello e dos provedores de IA permanecem no servidor.
- Destino, listas e etiquetas são validados novamente com dados atuais do Trello antes da criação.
- A chave de idempotência e o botão desabilitado durante o envio evitam repetições concorrentes na instância. Para manter essa garantia, execute uma réplica do app; não há armazenamento externo nem coordenação entre múltiplas réplicas.
- Sem credenciais de serviços, a interface informa a configuração pendente; não usa dados de demonstração.
