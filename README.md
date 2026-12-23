# 3Sure · Painel dos Sócios

Painel administrativo interno da **3Sure — Tecnologia e Inovação**, feito para os 3 sócios
(Guilherme, Eduardo e João Pedro). Identidade visual preta e dourada, baseada no logo oficial.

## O que tem

| Aba | Para quê |
|---|---|
| **Painel** | Resumo do dia: sua agenda, lembretes automáticos, receita recorrente x meta, vendas NFC, resultado do mês, ideias em destaque, investimentos e atividade da equipe |
| **Clientes** | Cadastro de clientes (ativos, pausados, encerrados), serviços, mensalidade, dia de cobrança, WhatsApp/Instagram em 1 clique |
| **Sites** | Cada projeto com os 3 links separados: site do cliente, painel do cliente (dono do estabelecimento) e painel administrativo. Status (protótipo → no ar), copiar/abrir link, ver só um tipo de link
| **Vendas NFC** | Registro de cada venda de plaquinha: modelo, quantidade, preço, custo, lucro, quem vendeu, pago/pendente, gráfico dos últimos 6 meses |
| **Prospecção** | Funil de leads (arrastar entre etapas). Ao fechar, vira cliente com um clique |
| **Agenda** | Tarefas com responsável, data, hora e prioridade. Lista (atrasadas/hoje/amanhã…) e calendário mensal (inclui dias de cobrança e lembretes de ideias) |
| **Ideias** | Mural de ideias com votos dos sócios, fixar no topo, data para lembrar e "virar tarefa" |
| **Financeiro** | Previsto para entrar x a pagar no mês (mensalidades dos clientes entram sozinhas), contas recorrentes, investimentos futuros com quanto guardar por mês, "quanto precisamos ter em conta" e projeção de caixa |

Extras: busca global (**Ctrl + K**), atualização em tempo real entre os 3, backup em JSON (ícone de download no menu), funciona no celular.

## Rodar localmente

```bash
npm install
npm run dev
```

Sem configurar o Supabase, o painel abre em **modo demonstração** (dados de exemplo salvos só no navegador).

## Colocar no ar (Supabase + Vercel)

1. Crie um projeto no [Supabase](https://supabase.com) e rode `supabase/migrations/001_init.sql` e depois `002_sites.sql` no **SQL Editor**.
   Isso cria as tabelas, libera acesso **somente** aos 3 e-mails dos sócios e bloqueia cadastro de qualquer outro e-mail.
2. Em **Authentication → URL Configuration**, coloque a URL do site (ex.: `https://3sure-admin.vercel.app`) em *Site URL* e *Redirect URLs*.
3. Na Vercel, importe este repositório e configure as variáveis:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Cada sócio entra no site → **Primeiro acesso** → cria a senha → confirma pelo e-mail.

## Personalizar

- **Cores da marca:** `src/styles/theme.css`
- **Sócios (nomes/e-mails):** `src/config/partners.ts` **e** a função `is_partner()` no SQL
- **Listas (serviços, modelos de NFC, categorias):** `src/lib/options.ts`
- **Logo:** `public/logo-full-t.png`, `public/logo-icon.png`

## Lembretes por e-mail (automático)

Todo dia por volta das **8h (horário de Brasília)** a Vercel chama `/api/lembretes`.
Cada sócio recebe um e-mail com as demandas da Agenda que são dele (ou de "Todos os sócios") e estão
**atrasadas, vencem hoje ou vencem amanhã**. Se não houver nada, nenhum e-mail é enviado.

Variáveis na Vercel (Settings → Environment Variables), **sem** o prefixo `VITE_`:

| Variável | O que é |
|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | Chave **secreta** do Supabase (Project Settings → API Keys → `secret` / `service_role`) |
| `GMAIL_USER` | `3sure.equipe@gmail.com` |
| `GMAIL_APP_PASSWORD` | Senha de app do Gmail (Conta Google → Segurança → Verificação em duas etapas → Senhas de app) |
| `CRON_SECRET` | Uma senha qualquer, longa, que protege o endereço |

Testar na hora (sem enviar): `https://3sure-admin.vercel.app/api/lembretes?chave=SEU_CRON_SECRET&simular`
Enviar de verdade agora: `https://3sure-admin.vercel.app/api/lembretes?chave=SEU_CRON_SECRET`

Código: `api/lembretes.ts` (envio) e `api/_lib/lembretes.ts` (quem recebe o quê e o visual do e-mail).
