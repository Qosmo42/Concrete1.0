# client

<!-- agents-index:begin -->
## Index

### `api.js`

| Function | Lines | Parameters | Description |
| --- | --- | --- | --- |
| `endpoint` | 8-10 | `path` | Monta o endereço das rotas do host a partir da base do documento. |
| `api` | 17-38 | `path, options = {}` | Chama as rotas do host e converte erro HTTP em exceção com a mensagem do servidor. |
| `formatBRL` | 41-44 | `cents` | Formata centavos como moeda brasileira para exibição. |
| `centsToInput` | 47-49 | `cents` | Formata centavos como texto editável no campo de alvo. |
| `formatCollectedAt` | 52-63 | `iso` | Formata a data e a hora da coleta em pt-BR, ou vazio quando inválida. |
| `inputToCents` | 70-84 | `value` | Converte o texto digitado em centavos. |
| `effectivePrice` | 87-92 | `offer` | Preço efetivo em centavos de uma oferta, Pix com reserva no cartão. |
| `offersForBoard` | 101-113 | `offers, boardId` | Ofertas de uma placa ordenadas do menor para o maior preço efetivo. |
| `dailyLowestSeries` | 124-156 | `history, boardId, days = 30` | Menor preço da placa por dia, no fuso de São Paulo, dos dias mais recentes para trás até o limite pedido. |
| `inputValue` | 162-165 | `event` | Extrai o texto de um evento de campo de entrada. |

### `board-card.js`

| Function | Lines | Parameters | Description |
| --- | --- | --- | --- |
| `formatSeriesDay` | 16-18 | `day` | Formata o dia `YYYY-MM-DD` da série diária como dia e mês com ano curto. |
| `formatPercent` | 21-24 | `value` | Formata um percentual absoluto em pt-BR. |
| `sparklinePoints` | 27-38 | `series` | Converte os pontos diários em pontos de linha no espaço 100 por 32 do mini gráfico. |
| `BoardCard` | 46-199 | `board, summary, actions` | Desenha o cartão de uma placa com preço, alvo e oferta. |

### `entry.js`

| Function | Lines | Parameters | Description |
| --- | --- | --- | --- |
| `apply` | 24-45 | `ctx` | Registra dicionário e componentes nos slots do host. |

### `i18n.js`

| Function | Lines | Parameters | Description |
| --- | --- | --- | --- |
| `translate` | 7-7 | `key` | Tradutor ativo ligado pelo entry do cliente. |
| `setTranslate` | 10-12 | `fn` | Liga o tradutor do host ao módulo. |
| `t` | 15-17 | `key` | Traduz a chave no idioma ativo do host. |

### `panel.js`

| Function | Lines | Parameters | Description |
| --- | --- | --- | --- |
| `PanelIcon` | 22-30 | none | Desenha o ícone da placa mãe usado na barra lateral. |
| `openSettings` | 33-52 | `ctx` | Rota para as configurações do pacote, sem lançar quando indisponível. |
| `openSettings.step` | 39-46 | none | Procura a raiz de configurações na página e rola até ela. |
| `Panel` | 55-300 | `props` | Página do painel com cartões por placa e estado das lojas. |

### `searchable-multi-select.js`

| Function | Lines | Parameters | Description |
| --- | --- | --- | --- |
| `filterOptions` | 18-22 | `options, query` | Filtra opções por trecho de texto sem diferenciar acentos. |
| `normalize` | 24-29 | `value` | Normaliza texto para comparação sem acentos e em minúsculas. |
| `createSearchableMultiSelect` | 31-158 | `{ React, Input, Checkbox, Button }` | Cria o componente de seleção múltipla com busca. |
| `createSearchableMultiSelect.SearchableMultiSelect` | 34-155 | `{ label, values, options, onChange, summary, placeholder, searchLabel, emptyMessage, clearLabel, disabled = false, }` | Campo de seleção múltipla com painel de busca e opções marcáveis. |
| `createSearchableMultiSelect.SearchableMultiSelect.close` | 54-57 | none | Fecha o painel e limpa a busca. |
| `createSearchableMultiSelect.SearchableMultiSelect.onPointerDown` | 61-65 | `event` | Fecha o painel ao clicar fora do campo. |
| `createSearchableMultiSelect.SearchableMultiSelect.onKeyDown` | 66-68 | `event` | Fecha o painel ao apertar Escape. |
| `createSearchableMultiSelect.SearchableMultiSelect.toggle` | 78-83 | `optionValue` | Marca ou desmarca uma opção da lista. |

### `settings.js`

| Function | Lines | Parameters | Description |
| --- | --- | --- | --- |
| `Field` | 32-38 | `label, hint, control` | Campo rotulado com ajuda opcional abaixo do controle. |
| `BundleSettings` | 41-257 | `props` | Formulário de configurações do pacote. |
| `BundleSettings.panelFor` | 142-149 | `content` | Monta o painel de conteúdo da aba ativa com papel e rótulos. |
| `BundleSettings.coletaPanel` | 151-171 | none | Monta os campos da aba Coleta. |
| `BundleSettings.opcoesPanel` | 173-184 | none | Monta a subseção do interruptor na aba Opções. |
| `BundleSettings.lojasPanel` | 186-204 | none | Monta o seletor múltiplo de lojas ativas. |
| `BundleSettings.mercadoPanel` | 206-225 | none | Monta a seção do Mercado Livre na aba própria. |
<!-- agents-index:end -->
