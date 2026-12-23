# dsh-placas-preco

<!-- agents-index:begin -->
## Index

### `index.js`

| Function | Lines | Parameters | Description |
| --- | --- | --- | --- |
| `readVersion` | 24-30 | none | Lê a versão a cada montagem, para refletir o pacote em disco. |
| `loadCatalog` | 33-39 | none | Lê o catálogo de placas e lojas. |
| `apply` | 54-239 | `ctx, applied` | Monta as rotas do painel. |
| `apply.mlFail` | 68-76 | `error` | Traduz erro do Mercado Livre em erro HTTP com mensagem simples. |
| `apply.mlSaveCredentials` | 78-85 | `input` | Salva credenciais do aplicativo no cofre e devolve o estado. |
| `apply.mlExchange` | 87-93 | `code, redirectUri` | Troca o código de autorização por token e devolve a conexão. |
| `apply.mlCollect` | 98-101 | `board` | Busca a placa na API oficial com o token vigente. |
| `apply.effectiveSettings` | 107-122 | `saved` | Junta os padrões do manifesto com os ajustes salvos pelo painel. |
| `apply.getSettings` | 124-127 | none | Devolve configurações efetivas com a lista de lojas. |
| `apply.applySettings` | 129-136 | `patch` | Grava o ajuste do painel e devolve as configurações novas. |
| `apply.getState` | 138-141 | none | Devolve estado salvo junto com catálogo de placas e lojas. |
| `apply.applyTarget` | 143-149 | `boardId, centavos` | Grava ou limpa o preço alvo de uma placa. |
| `apply.collectAndStore` | 161-205 | `targetBoards, replaceAll` | Roda a coleta das placas pedidas e grava o resultado. |
| `apply.refresh` | 207-209 | none | Roda a coleta completa e persiste ofertas e histórico. |
| `apply.refreshBoard` | 212-216 | `boardId` | Coleta uma placa só e grava o resultado sobre as ofertas dela. |
<!-- agents-index:end -->
