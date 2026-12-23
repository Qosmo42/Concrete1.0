# Agentes de IA do Finanpy

Agentes especialistas na stack do projeto, usados pelo Claude Code.

## Índice

| Agente | Descrição | Quando usar | MCP servers |
|---|---|---|---|
| [backend-django](backend-django.md) | Desenvolvedor backend Python e Django | Models, migrações, signals, forms, views, rotas, admin e settings | context7 |
| [frontend-django-tailwind](frontend-django-tailwind.md) | Desenvolvedor frontend Django Template Language e TailwindCSS | Templates, componentes, estilos, responsividade e build do Tailwind | context7 |
| [qa-tester](qa-tester.md) | Engenheiro de QA | Verificar funcionamento e design no navegador; escrever testes automatizados | playwright, context7 |

## Fluxo sugerido

1. `backend-django` implementa a regra de negócio e informa o contexto entregue aos templates.
2. `frontend-django-tailwind` constrói a tela.
3. `qa-tester` verifica e relata os problemas ao agente responsável.

## Como usar

Cite o agente no pedido ao Claude Code:

```
Use o agente backend-django para implementar a tarefa 4.1 do PRD
Use o agente qa-tester para validar o cadastro e o login
```

## Pré-requisito: MCP servers

Os agentes dependem dos servidores `context7` e `playwright`, com exatamente esses nomes. Para configurá-los, é preciso ter o Node.js instalado e criar um arquivo `.mcp.json` na raiz do projeto:

```json
{
  "mcpServers": {
    "context7": {
      "command": "cmd",
      "args": ["/c", "npx", "-y", "@upstash/context7-mcp@latest"]
    },
    "playwright": {
      "command": "cmd",
      "args": ["/c", "npx", "-y", "@playwright/mcp@latest"]
    }
  }
}
```

No Linux ou macOS, use `"command": "npx"` e remova `"/c", "npx"` dos argumentos.

Depois, reinicie o Claude Code, aprove os servidores e confira a conexão com `/mcp`.
